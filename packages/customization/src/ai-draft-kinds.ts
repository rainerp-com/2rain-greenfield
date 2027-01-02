import { ASKED_WHEN_GUIDANCE } from './asked-when-draft.js';
import { AskedWhenSchema } from '../../canonical-model/src/asked-when-schema.js';
import { RecordPartEntrySchema } from '../../canonical-model/src/record-parts.js';
import { AuthoredLogicBlockSchema } from '../../canonical-model/src/logic-block.js';
import { StockLeaves } from '../../canonical-model/src/move-condition.js';
import { PLANNED_STAGE_LABELS } from './bill-stage-words.js';
import {
  DRAFTER_RECORD_FACTS,
  RECORD_FACT_GUIDANCE,
} from './record-fact-draft.js';
import { BILLS_PAID_GUIDANCE, DRAFTER_BILLS_PAID } from './bills-paid-draft.js';
import {
  CREDIT_LIMIT_GUIDANCE,
  DRAFTER_CREDIT_LIMIT,
} from './credit-limit-draft.js';
import { CustomerLinkDrafterInput } from './customer-link.js';
import { LINE_TABLE_LIMIT } from './apply/shared.js';
import { TemplateBindingChoicesSchema } from './record-template-binding.js';
import { z } from 'zod';
import { PAID_AHEAD_ROLES } from '../../canonical-model/src/recognition.js';
import { RecordTypeReuseListSchema } from './record-type-reuse-schema.js';
import {
  CREDIT_INVOICE_LINES,
  STAFF_CREDIT_ROLES,
} from '../../canonical-model/src/record-members.js';
import {
  ConditionPredicateSchema,
  ConditionSchema,
} from '../../canonical-model/src/schemas.js';
import {
  STAFF_LINE_FORMATS,
  STAFF_LINE_VALUE_TYPES,
  STAFF_STOCK_PLANS,
  isStaffStockPlan,
  type StaffLineValueType,
} from '../../canonical-model/src/record-members.js';
import type { LinkedDocumentChoice } from './linked-document-draft.js';
import {
  ResourceBlockDraft,
  ResourceEligibilityDraft,
} from './booking-rules.js';
import { BookingClassDraft } from './booking-class.js';
import {
  BookableResourceDraft,
  BookingSlotDraft,
  BookingSlotTasksDraft,
} from './booking-slot.js';
import { BookingStatesDraft } from './booking-states.js';
import { LinkedStepDraft } from './linked-step.js';
import { LineStockDraft } from './line-stock-draft.js';
import { BindRatePlanDraft } from './billing-binding-draft.js';
import { DocumentGenerationDrafterInput } from './document-generation-draft.js';

import { DISPLAY_OPERATIONS } from './calculated-display-draft.js';
import { draftId, draftName } from './change-kinds/draft-ids.js';
import {
  CHANGE_KINDS,
  boardView,
  bookingSet,
  calendarView,
  drafterKindEntries,
  drafterSelectionEntries,
  inRegistryOrder,
  resourceRowsView,
  timelineView,
} from './change-kinds/index.js';
import {
  DERIVED_VALUE_DRAFTER_GUIDANCE,
  SPOKEN_FORMULA_GUIDANCE,
} from './derived-value.js';
import { STRUCTURE_DRAFTER_GUIDANCE } from './structure.js';
import {
  OpenItemPostingChoiceSchema,
  CUSTOMIZATION_CHANGE_MEMBER_KINDS,
  CUSTOMIZATION_MEMBER_SCHEMAS,
  CUSTOMIZATION_PATCH_KINDS,
  MAX_CUSTOMIZATION_CHANGE_PATCHES,
  type CustomizationPatchKind,
} from './patch.js';
import { MAP_VIEW_DRAFTER_GUIDANCE, MapDraftSchema } from './map-revision.js';
import { PopupCommandSchema } from './popup-revision.js';
import { PresentationDraftSchema } from './presentation-revision.js';
import { ReportDraftSchema } from './report-revision.js';
import { MeasureDraftSchema } from './measure-revision.js';
import { VALIDATION_COMPARISONS } from './validation-draft.js';
import { RecordFact } from './when-then.js';
import { DeclareOpenItemSchema } from './open-item-role.js';
import { WorkflowDrafterInputSchema } from './workflow-draft.js';
import {
  DocumentTemplateDraftSchema,
  DocumentTemplateRetireDraftSchema,
} from './document-template-draft.js';
import {
  CALENDAR_MONTH_WORDS,
  CALENDAR_PRICE_WORDS,
  FIRST_TIME_BILL_WORDS,
  HOUR_BLOCK_WORDS,
  PRICE_REACHED_WORDS,
  PRICING_WINDOW_WORDS,
  STARTED_DAYS_WORDS,
} from './pricing-window-words.js';

/**
 * What the AI drafter accepts for each patch kind, and the description of it
 * the model reads, GENERATED from these schemas (MIGRATION-RULE rule 12). A
 * kind whose persisted member the model can emit directly is described by
 * its own patch schema. A kind whose member records digests, revision IDs or
 * derived IDs (boards, layouts, validations, calculated displays, address,
 * map and files members) is drafted as a choice of listed IDs (rule 10) and
 * converted to the member by the drafter (`ai-draft.ts`), never by the model.
 *
 * Every kind in CUSTOMIZATION_PATCH_KINDS is either covered here or carries a
 * dated, named exception in DRAFTER_EXCEPTIONS; the coverage test fails
 * closed on anything else.
 */
export interface DrafterKind {
  /** The tool input this kind is drafted as. */
  readonly input: z.ZodType;
  /** When to use the kind, beyond what its schema states. */
  readonly guidance: string;
  /** Keys of the schema the model never supplies. */
  readonly hidden?: readonly string[];
}

export interface DrafterException {
  /** ISO date the exception was recorded. */
  readonly since: string;
  readonly owner: string;
  readonly reason: string;
}

const id = draftId;
const name = draftName;
/**
 * Consent words, counted in code points as the server counts them
 * (ConsentTextSchema), so a draft the server would take is never refused
 * here, nor one it would refuse let through (fix round 1 P9).
 */
const consentText = z
  .string()
  .max(16_000)
  .refine((text) => {
    const count = [...text.normalize('NFC')].length;
    return count >= 20 && count <= 4000;
  }, 'Consent text is 20 to 4000 characters.');
const member = (kind: string): z.ZodType => {
  const schema = CUSTOMIZATION_MEMBER_SCHEMAS[kind];
  if (!schema) throw new Error(`no patch schema for ${kind}`);
  return schema;
};

/** Drafted as choices; the drafter turns each into its patch member. */

/**
 * FAB-GAPS-3 F3 (row 1): lines cannot have their own lines. The drafter
 * steers work with its own stages, people, hours or materials to a record
 * type linked to its parent (ROLLUPS-S1 refuses the nested table at apply).
 */
export const PHASE_AS_RECORD_GUIDANCE =
  'Work that has its own stages, people, hours, time or materials (phases, visits, tasks) is a record type linked to its parent, never a line table; put its materials as that record’s line table. A line table never gets its own line table.';

export const DRAFTER_SELECTION_SCHEMAS = {
  // BOM-1: a fill is drafted as a choice over a listed line fill offer.
  declareLineFill: z.strictObject({
    kind: z.literal('declareLineFill'),
    sourceLink: id,
    targetLines: id,
    sourceLines: id,
    quantity: id,
    batch: id.optional(),
    copy: z
      .array(z.strictObject({ to: id, multiply: z.boolean() }))
      .min(1)
      .max(24),
    states: z.array(id).min(1).max(12),
    // BOM-2: add after existing lines; round up to whole units.
    append: z.boolean().optional(),
    roundUp: z.boolean().optional(),
  }),
  addReportRevision: z.strictObject({
    kind: z.literal('addReportRevision'),
    report: ReportDraftSchema,
  }),
  addMeasureRevision: z.strictObject({
    kind: z.literal('addMeasureRevision'),
    measure: MeasureDraftSchema,
  }),
  addValidation: z.strictObject({
    kind: z.literal('addValidation'),
    entity: id,
    validation: z.strictObject({
      fieldId: id.optional(),
      check: z.enum([
        'required',
        'minimum',
        'maximum',
        'maximumLength',
        'notBeforeToday',
        'compareFields',
        'atLeastOne',
        'whenThen',
        'formula',
      ]),
      /** With whenThen: listed facts of the record; without when, always. */
      when: RecordFact.optional(),
      then: RecordFact.optional(),
      fieldIds: z.array(id).min(2).max(12).optional(),
      limit: z.string().optional(),
      message: z.string().min(1).max(240).optional(),
      operator: z
        .enum(VALIDATION_COMPARISONS.map(([value]) => value) as [string])
        .optional(),
      otherFieldId: id.optional(),
      relationId: id.optional(),
      /** A listed action it stops; left out, it is asked at a save. */
      action: id.optional(),
      /** FORMULAS-1: with check formula, as text; examples by field ID. */
      formula: z.string().max(2_000).optional(),
      passes: z.record(id, z.string()).optional(),
      refused: z.record(id, z.string()).optional(),
    }),
  }),
  addCalculatedDisplayField: z.strictObject({
    kind: z.literal('addCalculatedDisplayField'),
    surface: id,
    calculation: z.strictObject({
      label: name,
      operator: z.enum(DISPLAY_OPERATIONS.map(([op]) => op) as [string]),
      leftFieldId: id,
      rightFieldId: id,
      listSurfaceId: id.optional(),
    }),
  }),
  // CHANGE-KIND-SCAFFOLD-1: derived from each kind's descriptor.
  ...drafterSelectionEntries(
    inRegistryOrder(CHANGE_KINDS, [calendarView, boardView]),
  ),
  addLayoutRevision: z.strictObject({
    kind: z.literal('addLayoutRevision'),
    surface: id,
    mode: z.enum(['create', 'edit', 'detail']),
    layoutEdit: z.strictObject({
      action: z.enum([
        'create',
        'move',
        'rename',
        'up',
        'down',
        'hideFill',
        'showFill',
        'askSameName',
        'skipSameName',
        'showWhen',
        'addPart',
        'changePart',
        'removePart',
      ]),
      member: id.optional(),
      label: name.optional(),
      destination: id.optional(),
      /** showWhen: absent or null shows the field always. */
      when: ConditionSchema.nullable().optional(),
      part: z
        .strictObject({
          label: name.optional(),
          entries: z.array(RecordPartEntrySchema).min(1).max(24).optional(),
          when: ConditionSchema.nullable().optional(),
        })
        .optional(),
    }),
  }),
  addAddressField: z.strictObject({
    kind: z.literal('addAddressField'),
    entity: id,
    label: name,
    required: z.boolean().optional(),
  }),
  addMapPlacement: z.strictObject({
    kind: z.literal('addMapPlacement'),
    addressField: id,
    surface: id.optional(),
    sectionId: z.string().min(1).max(512).optional(),
  }),
  addMapViewRevision: MapDraftSchema,
  addDocumentField: z.union([
    z.strictObject({
      kind: z.literal('addDocumentField'),
      entity: id,
      label: name,
      required: z.boolean().optional(),
      maxCount: z.number().int().min(1).max(20).optional(),
      categories: z.array(name).max(20).optional(),
      accepted: z.enum(['files', 'images']).optional(),
    }),
    // SIGN-SLOT-CUSTOMIZE S3 (§5.5): a signature slot and its sign link.
    z.strictObject({
      kind: z.literal('addDocumentField'),
      type: z.literal('signature'),
      entity: id,
      template: id.optional(),
      signer: id.optional(),
      label: name.optional(),
      signerLabel: name.optional(),
      capacityLabel: name.optional(),
      consentTitle: z.string().trim().min(1).max(120).optional(),
      consentText,
      locale: z.enum(['en-CA', 'en-US', 'fr-CA']).optional(),
      linkLabel: name.optional(),
    }),
  ]),
  amendSignatureConsent: z.strictObject({
    kind: z.literal('amendSignatureConsent'),
    slot: id,
    /** The slot's record type, when two record types share a slot name. */
    entity: id.optional(),
    consentTitle: z.string().trim().min(1).max(120).optional(),
    consentText,
    locale: z.enum(['en-CA', 'en-US', 'fr-CA']).optional(),
  }),
  guardMove: z.strictObject({
    kind: z.literal('guardMove'),
    entity: id,
    /** A listed move (operation ID) of that record type. */
    action: id,
    /** A listed link of that record type to a record type with stages. */
    link: id.optional(),
    /** Listed stage IDs of the linked record type. */
    states: z.array(id).min(1).max(12).optional(),
    /** The move also goes ahead for a record that links to none. */
    whenEmpty: z.literal('allow').optional(),
    /** Instead of a link: no booking of the record waits or is out. */
    notBooked: z.literal(true).optional(),
    /** With notBooked: nor has anything else it now. */
    nobodyHas: z.literal(true).optional(),
    /** With nobodyHas, for a type listed as stock: the slip that takes it out. */
    stockLeaves: StockLeaves.optional(),
    /** Or: lines of the record have one of the listed answers (labels). */
    linesIn: z
      .strictObject({
        lines: id,
        when: id.optional(),
        field: id,
        answers: z.array(z.string().min(1).max(80)).min(1).max(12),
        whenNone: z.literal('allow').optional(),
        stays: z.literal(true).optional(),
      })
      .optional(),
    /** Or: all its lines ask for was taken from stock. */
    partsTaken: z.literal(true).optional(),
    /** Or: nobody is clocked in on it. */
    clocksStopped: z.literal(true).optional(),
    /** Or: nothing taken from stock is still out. */
    partsBack: z.literal(true).optional(),
    /** Or: nothing taken and still out is missing from an issued invoice. */
    partsBilled: z.literal(true).optional(),
    ...DRAFTER_RECORD_FACTS,
    /** Or: the customer stays within the credit limit. */
    ...DRAFTER_CREDIT_LIMIT,
    /** Or: its bills are paid. */
    ...DRAFTER_BILLS_PAID,
    otherwise: z.enum(['refuse', 'warn']).optional(),
    /** Instead of link and states: a listed signature slot of that type. */
    signature: id.optional(),
    /** Instead: a listed files field of that type holds a file. */
    filesGiven: id.optional(),
    /** Instead: "When …, then …" over listed facts; without when, always. */
    when: RecordFact.optional(),
    then: RecordFact.optional(),
    message: z.string().min(1).max(240).optional(),
    /** Of which records it is asked at all; null: of every one again. */
    askedWhen: AskedWhenSchema.nullable().optional(),
  }),
  addUploadCategory: z.strictObject({
    kind: z.literal('addUploadCategory'),
    filesField: id,
    label: name,
    maxCount: z.number().int().min(1).max(20).optional(),
    accepted: z.enum(['files', 'images']).optional(),
  }),
} as const;

export const DRAFTER_KINDS = {
  declareResourceBlock: {
    input: ResourceBlockDraft,
    guidance:
      'Prevent new bookings of a bookable resource, or of a member of a reservable class, by its status. They are refused while its required choice field or its lifecycle state ("State") has any selected value. Use the offered resource, field and value IDs. Existing bookings keep their release and recovery commands. A named resource (one offering capacityFields and timeOffSources) can also carry a plan, alone or beside the status: calendar {days: ISO weekdays 1 (Monday) to 7 (Sunday), ascending, from and to as HH:MM, to may be 24:00} keeps every hold and confirmation inside working hours in the business time zone; timeOff {entityId, relationId, fromFieldId, toFieldId} from a listed timeOffSource refuses bookings that overlap a listed day-off record (whole days from..to); capacityFieldId names a listed whole-number field: how many bookings may overlap (blank reads 1); overbook true (needs a capacity) adds an Overbook action per role under its own permission, which no role holds until the owner grants it. To change a declared rule, retire it and declare it again in the same change. A resource listed with steps is moved by actions of other records: when a step goes from one selected state value to another (both its from and its to are in values), give steps an answer for it, {entity, action, link, keeps}: keeps true when that record still has the resource afterwards, false when it passes it on. A later action of that record moves the resource on from the stages in laterFrom; when none of them is selected it usually passes it on. Its answered member is the answer it has now; keep it unless the request changes it. If the request does not say which, ask, naming the action. Leave steps out when no listed step does. On a resource listed with laterValues, later names those of the selected values, each one of laterValues, ("in repair") that stop only what happens now: a booking that begins later can then be made and the person is told; handing it over still waits. Give it only when the request says so, never for a value the resource may not come back from, such as a loss.',
  },
  declareResourceEligibility: {
    input: ResourceEligibilityDraft,
    guidance:
      'For an offered hold, compare one candidate field with any of the selected work fields. A required match on the candidate itself refuses new demand when all selected work values are blank: no candidate is eligible. A related child or link list can only guide offers and automatic picks (required false).',
  },
  declareBookingClass: {
    input: BookingClassDraft,
    guidance:
      'Reserve a quantity of interchangeable records now and assign individual members later. Choose the class and member record types, and the record type that owns the reservation (defaults to the class). Each takes an entityId. Specify a listed queryId or writePermission when ambiguous. Use class commands after activation to enroll individual records.',
  },
  declareBookableResource: {
    input: BookableResourceDraft,
    guidance:
      'Make a record type bookable: each record has a diary and can be held for one job at a time. Declaring a resource on its own changes nothing in the published app; it becomes bookable when the first role that books it is published. Use declareBookingClass instead when units are interchangeable and assigned later. holdSeconds (default 900, at most 86400) is how long a hold lasts before it expires.',
  },
  declareBookingSlot: {
    input: BookingSlotDraft,
    guidance:
      "Let a company-owned record book one named resource in a role (a visit books a van and two installers: two roles). Declare the resource bookable earlier in the same change set unless it already is. role is a lowercase key (letters, digits, underscores) and roleLabel its name. Each role gets Hold, Confirm, Cancel and Change hours; anyone who may edit the owner record may hold. fulfilment tracked means the business records each hand-over and return (a person confirms each; billing from possession needs it); scheduled (the default) means the booking simply ends. maxBackdateDays (0-31, default 0) is how many days late a hand-over or return may be recorded. When booking happens (quote, order or contract) is each business's choice: set it with limitBookingStates. A role name and its fulfilment are permanent.",
  },
  limitBookingStates: {
    input: BookingStatesDraft,
    guidance:
      'Let a listed booking role be booked only in some states of its owner record. Name the states by their listed labels: a rental books its unit only once the rental order is Reserved, never at quote. action limit lists the states in which Hold, Confirm and Change hours are allowed; action open allows booking in every state again. Cancel is always allowed. A booking made earlier is kept when the record moves to another state, unless release is true: then the record cannot leave those states (by any action: a move, stock, posting or settlement) nor be archived while the booking is held, confirmed or in use (a cancelled record keeps no booked resource; cancel or return the booking first). release is offered only where canRelease is true. Only listed roles and states.',
  },
  declareDocumentGeneration: {
    input: DocumentGenerationDrafterInput,
    guidance:
      "Add a button on a listed record type (raiseFrom) that creates a record of another listed type (creates): a project phase raising a work order. backLink is a listed link on the new record that points back. copy lists {from, to} pairs from the listed header copies (every required one must be filled); copyLines optionally copies one listed line table into another with its listed copies; moreLines copies more, all made or none. Two lists from the same lines each need only {field, options}, a listed choice of the line, with no answer in both. Where a listed copy has answers, answers {to, map} says what each becomes. whenStates optionally limits the button to listed states. repeat once (the default) creates one record per source record; eachPress creates another on every press. writesChoice {field, option} writes one listed choice into every record the button makes; where the listed pair has whole, a second button makes the same type from the same record when it writes a choice of its own, and first is then the choice the button that is there already writes from now on (only where whole.writes is null). label is the button name. A person presses it; it never names an amount or an ID that was not listed. To bill a record's lines onto a separate invoice draft instead, set only label and billMapping, a listed billing key copied exactly (a key described as 'what was taken × a price' bills only the stock its lines took on confirmed slips, once per slip line, less what was put back; use it for lines that take from stock; a key described as 'in shares' bills a part of each line at a time, up to a percent a person types at each press, never above 100 %: use it for work billed in stages, and the one with a deposit when an agreed deposit is taken off in step; where the listed mapping has billTotal, also set billTotal to the listed amount that is the line's total: the press compares it with what is billed and names a line agreed at another amount; when the request does not say which, ask); where the listed mapping has billRole, also set billRole to the listed account the billed lines are posted to (when the request does not say which, ask); where the listed mapping has billDiscounts, also set billDiscounts: one {into, from} for each listed discount field, from a listed value of the lines or null for none. Never guess which discount is the customer's: when the request does not say, ask. With label and billMapping or time, whenStates optionally lists the listed stages in which the record is billed; left out, it is billed in every stage except a cancelled one (listed with cancelled true). Choose stages only when the request says so. Each line says what is billed (a line of what was taken says so by itself): leave billWords out to take the listed suggestion, set it from the listed fields (into, and own or link or both) when the request names other words, or null when it asks for none. To add, change or take off the words of a billing button that is already live, set only label (the button's own) and buttonWords from the listed live billing buttons. For a page of what is done and not billed (\"ready to bill\"), set only label and readyToBill from the listed buttons; ask which stages mean done when the request does not say. To give a bill the day on which it is made, so that nobody types it, or to have it typed again, set only label and billDay from the listed buttons; only when the request asks for it. To say what the lines of a billing button that is already live are (one line is the agreed total of its record and stands for all of it, an extra comes on top, a line is never billed or waits until what is booked is back or a linked record is in a stage; a higher cost is charged on; a deposit follows the sections), set only label and lineRules from the listed buttons; never take a meaning from a name, ask which option means what. To bill the time people clocked on a record (Clock in, Clock out) at a selling rate per hour, set only label and time (and whenStates) from the listed clocked-time targets: rate is a listed selling rate (a number of the record, of a record it links to, or of a rate table you built, by person or not), never a pay rate; rounding exact, or quarterHourUp for each time entry; detail entry or person names people on the customer's invoice, total does not; approvedStates bills only time that ended before the record entered one of them. To collect every open billable record of listed record types onto a draft invoice for its customer and period (time, parts, deliveries, rentals, trips: one line each, billed once), set only label and collect from the listed collect targets: the quantity is any listed number of the record, stored or calculated (a formula of addDerivedValue: days with a minimum, a meter reading's difference, hours), and the price is a listed number, a listed linked price, or a price formula {expression, lookups?}: an expression in the formula language's number terms (field, decimalLiteral, arithmetic, least, greatest, round, conditional, as in addDerivedValue) over listed numbers of the record and the values of up to 2 lookups in a listed rate table (rows of a record type you built): {table, value, from?, on?, match?}, value the row's price, from where each band starts (the row with the largest from at or below on, default the quantity; without from exactly one row must match), match up to 2 listed keys such as a zone or a rate sheet; the expression reads a lookup as { kind: 'field', fieldId: its value }, and a listed linked price as { kind: 'path', relationIds: [its via], fieldId } (a customer's discount, read from the customer when the button is pressed). A band, a zone, a weight break or a customer rate is a lookup, never a separate kind. The amount is quantity x price, rounded once half to even; a draft follows the rate table until it is issued, and an issued invoice never reprices. To let a person take back everything one press made while nothing has happened with it, set only label and undo from the listed presses that can be undone; it adds no permission. To let a person move chosen lines of a record to another open one, or split them off into a new one, set only label and moveLines from the listed lines that can be moved; it adds no permission.",
  },
  addBookingSlotTasks: {
    input: BookingSlotTasksDraft,
    guidance:
      "Give a listed booking role (slotId) the Hold, Confirm and Cancel Tasks its owner's record page lacks, so a person books from the record. Hold takes effect when pressed; Confirm and Cancel are each confirmed by a person; the page also gets the 'See <Owner> bookings' read. The Tasks are offered in every state of the record until a state limit is set; limitBookingStates (BOOKING-SLOT-UI-3) is being built to limit them. Only listed roles, with action add. The same change kind says what stock a role moves, for a booked record that is also stock: action linkStock with slotId (a listed role that tracks hand-over and return), item (its listed link to an Item), location (its listed link to where it sits when it is available) and outLocation (a different listed link, to where it is when it is out), and optionally trackingNumber (its listed text field that is its own number; left out, its name), used when the item is followed by lot or serial number. With placeChanges true the location link may also be put right on a saved record by whoever may edit it, with a yes, only while the record is not booked or out and after its stock was moved there by a transfer. Each confirmed hand-over then moves one of that item to the out place in stock, and each return moves it back; the value of stock does not change. A role listed with a problem cannot be linked: say the problem. A listed link may be one a record can leave empty; such a record cannot be handed over. Make the links with required true in the change that creates a new booked record type; on a type that exists already a new link must be optional. Linking again with other choices replaces them; action unlinkStock removes the setting. Either is refused at publish while one of them is handed over. The same change kind also lets the booked record be exchanged for another one while the booking goes on (one breaks down, the customer gets another): action allowExchange with slotId (a listed role that tracks hand-over and return) adds an Exchange Task to its owner's page; the person picks another one that is free for the rest of the time, and when the role moves stock both move, or neither. The booking, its hours and its price stay. The right to exchange is new and given by name only, so say that the owner still has to give it to somebody. With allowExchange set, only when the person asks for it: sameLink, a listed one of sameLinks (its kind, its size), so that only one with the same record there can take the place; askReason true, so that a reason must be typed; and writeDown, so that each exchange is written down as a record of its own, a listed one of records: record, link (one of its links), cameBack and wentOut (two different ones of its bookedLinks: the one that comes back, the one that goes out), copies from its header (every required one), day (one of days), reason (one of texts) and undo (one of undos, the action that calls it off when the next exchange puts the first one back). Delivery and collection jobs of an exchange are made by rules on that record type (declareFollower), never here. Allowing again with other choices replaces them: repeat the ones listed under asks that should stay. action stopExchange takes the Task off again. A role listed with a problem cannot be allowed: say the problem. The same change kind also records when the booked record did not work while it was out, so that the time is not charged: action recordDownTime with slotId (a listed role that tracks hand-over and return) adds three Tasks to its owner's page: it is down (since when, until when if known, and why), it works again, and take the last entry off. Price rules that charge from the hand-over to the return leave that time out; an issued invoice never changes, the next one is smaller or a credit is owed. No right is made: whoever may hand over may record it. Action stopDownTime takes the Tasks off again. A role listed with a problem cannot have it: say the problem. The same change kind also lets the charge stop before the booked record is back (the customer is done with it, and it is fetched days later): action allowChargeStop with slotId (a listed role that tracks hand-over and return) adds a Task that stops the charge now or on a day still to come, and one that lets it go on; the booked record stays out until its return is recorded, and no right is made. Action removeChargeStop takes both off again. A role listed with a problem cannot have itsays which two dates of the record a listed role books for: action takePeriod with slotId, start and end (two different listed dates of that role); Hold then starts from them, the review compares when a person chooses other hours, and the page says so when the dates change after booking; a booking is never moved by itself. Action leavePeriod removes it. The same change kind also lets a person change the dates of a booking on the page of the record that books, longer or shorter: action allowDates with slotId (a listed role) and, when the record's own dates should follow the booking, start and end (two different listed dates; take the listed suggestion unless the request names others; without them only the booking changes, so say that the record's dates stay). The page names another booking in the way and shows the price for the old and the new dates before the person confirms; no new right is made. Action stopDates takes the button off again. A role listed with a problem cannot be allowed: say the problem. The same change kind also lets what is booked be handed over after its booked end has passed: action allowLate with slotId (a listed role whose dates can already be changed; if they cannot, say that this comes first); the hand-over then asks for the new end and moves the booking to it together, or does neither; nobody gets a right. Action stopLate takes it off again. The same change kind also says what a person is asked when something is booked in a role: action chooseMaking with slotId (a listed role) and what is not asked any more: begins (now: it begins right away), length (count and unit, hours or days: it ends so long after it begins), amount (one: where some of a kind can be asked for it is always one), firm (atOnce: one yes holds and confirms it). Name every part that should not be asked, also those listed under making that should stay; what is left out is asked. Ask the person for the length, never make one up. Nobody gets a right, and what is booked already stays as it is. Action askMaking takes all of it off again. The same change kind also lets a person put right what was recorded of a hand-over or a return (it was at another time, or it never happened): action allowCorrections with slotId (a listed role that tracks hand-over and return) adds three Tasks to its owner's page. The rent follows, and stock when the role moves it; an issued invoice does not change; a reason is asked and a person confirms. It uses a right that exists already, named in the list, so say who has to hold it; no new right is made. Action stopCorrections takes the Tasks off again. A role listed with a problem cannot be allowed: say the problem. The same change kind also lets some of a kind be asked for beside the ones booked by name (two of the small ones, which ones is chosen at the hand-over): action askByKind with slotId (a listed role), kind (a listed one of its kinds: the record type whose records are the kinds; when none is listed, add a record type with a name first), short (stop: a booking that no longer fits is refused; warn: it is made, and the page says how many are free; ask the person which, never choose it for them) and optionally countsFrom (a listed date of the thing: it counts from that day). Named bookings and those by kind then share one count. After it is live a person adds each thing to its kind on the page of the kind; say so, because one that belongs to no kind is not counted. Asking again with other choices replaces them. Action stopByKind takes it off again.",
  },
  bindRatePlan: {
    input: BindRatePlanDraft,
    guidance:
      'Bill a listed rate plan version on a listed record type you built. Name its customer (a required link, or a required text field when no invoice is drafted), its currency field and its start and end date-times from the rate plan binding targets, and a time zone by its full name (such as America/Edmonton). source agreedInterval bills the agreed start to end; bookingPossession bills each hand-over to its return on a listed tracked role (slotId; no quantity then). With it, earlyHandOver says what a hand-over before the agreed start charges from: agreedStart unless the person asks for another (nothing before the start they agreed is charged); handOver only when the person asks for it, and say that the customer then pays for time before the agreed start; left out, nothing can be billed until the start is changed. timing sets, per plan component, when it is billed (advance or arrears; none for a one-off fee or a percentage). For time billed in advance, earlyEnd prorateAndRefund gives back what was not used after an early end, only when the person asks for it: the invoice type must list a credit, and the button that drafts the credit note is added with it; with bookingPossession also set earlyReturn, bill actualEnd. Set rhythm (an empty object) only when the person says that customers, or single records, are billed in a rhythm of their own on this record type: how often it is billed then follows the record, else its customer, else the schedule of the plan, and the fields it is said in are made; it needs a linked customer and a plan of time prices, never a fee that repeats or a meter; add ahead true only when some are billed ahead, with an invoice type that lists a credit and, for bookingPossession, earlyReturn bill actualEnd. Set pricedBy only when the person says that prices differ by what is booked, by a linked thing or by its kind: copy item and group exactly from one listed pricedBy offer of the record type (an item with a slotId needs source bookingPossession on that same slotId); a price may then be agreed for one record, one customer and one of these, one of these, or its kind, and the closest one is charged; add gaps fromList only when the person says that a missing price comes from the general list, the price for everyone. Left out, the rule has one set of prices for everything. Set serviceEnds only for a plan of nothing but amounts that repeat, billed by the agreed dates, when the person says what ends them: {kind: "onDay", fieldId} with a listed endDays date, whose day is the last one charged; {kind: "firstBack"} or {kind: "allBack"} when the first, or the last, of the things handed over for the record or its lines is back (only a record type listed with handsOver). Left out, they end with the agreed end; say so, and set wordsField so that the bill says what ended them. With drafts for a plan that has more than one time rate or a pricedBy, or that bills time with earlyHandOver, set wordsField to the first listed lineTexts field of the invoice type (absent when it lists none), so each line says which rates were used and why, and from when an early hand-over was charged; leave it out otherwise. With drafts, a person-confirmed Generate charges action drafts the charges onto a listed invoice type; the customer must then be a link to the record that invoice is addressed to, and each drafted line names a listed posting role when the invoice lists roles and a tax code when it is taxed. Never supply prices or IDs that were not listed. One binding per plan; a record type already billed (it lists boundAs) takes another binding only with a new binding name (such as fees), the customer it lists as boundCustomer and, with drafts, its boundInvoice and boundCurrency: the one Generate charges action then drafts every binding onto one invoice, all or nothing. It lists what each binding bills already (bound): never bind a second plan with time beside one with time (put both rates in one plan instead, also for two different tracked roles), never bill the same meter stream twice, and never bind a fixed fee with a component ID it already bills (a different fee needs its own ID). For new billing by a quantity times a rate (any calculated quantity, a rate table with bands, a second rate sheet), draft declareDocumentGeneration with collect instead: it combines with every record type and needs no plan.',
  },
  declareLineStock: {
    input: LineStockDraft,
    guidance:
      'Let the lines of a listed record type take parts from stock. Give lineTable (its listed lines ID), item (the listed Item link on those lines), quantity (a listed number field on the lines, how many are used), optional unit (a listed text or choice field), and location (a listed Location link, on the line or on the record, for where stock comes from). noun is what the lines hold in the business’s own word (default the lines table’s label). A person presses Take on the record and confirms every slip. costing is quantityOnly (the default) or withCost when the target lists it: withCost charges each slip to the record at moving average cost. To let a person enter the quantity in another unit (sell by the case, stock by the each), set unit to the stock unit field and enteredUnits {quantity, unit} to listed enteredQuantities and enteredUnits fields; a Unit conversion then writes quantity and unit in the item’s own stock unit. When the target lists recordsCost, costObjectLink record (only with withCost) also records each take’s cost of sales on the record, so it counts in the record’s profit. Optional hold: on (listed moves, never one back to the start) holds stock for the open lines, releaseOn (listed moves) releases it; only the moves named there hold or release, so list every release explicitly: every move into a state no move leaves must be in releaseOn (suggest the moves back to the start too). Optional takeIn: listed states of the record in which Take and Put back work; the record cannot leave them while a slip waits. Every way from the start into a takeIn state must pass a hold move after its last release move (a Reopen or Resume out of a released step must itself be a hold move); otherwise it is refused naming the way. A declined approval of a move on toward a takeIn state releases the record’s hold while it waits (declining a release move such as a Cancel keeps it), and the next approved move holds again for that record only. When the record’s lifecycle has an approval, takeIn is required and every take step and hold move must be reached only through the approval, unless the owner explicitly allows it in beforeApproval (take: listed states, hold: listed moves); never add those on your own. One per lines table, and only one lines table of a record type may have a hold; a second is refused, so leave its hold out and say so. A target listing adds costObjectLink already takes stock with cost: repeat its listed choices with costing withCost and costObjectLink record, and nothing else (no hold, takeIn or beforeApproval), which is the only change it allows. partReturns true lets a person say how many of each line come back, whether they are sent again (if not they are no longer owed; the ordered quantity stays), and name a place for goods that are not to be offered again; without it a slip comes back whole. Set it on new lines unless the owner wants only whole slips back, and say so. A target listing adds partReturns already takes stock and puts slips back whole: only when the owner asks for part returns, repeat its listed choices with its listed costing and partReturns true, and nothing else; nothing published changes by itself.',
  },
  addLinkedStep: {
    input: LinkedStepDraft,
    guidance:
      'When a person confirms a listed move, the same confirmation also does a listed step on the record a link names. The move is action (by its label) on entity, a listed record type; the step is link and operation, such as Hand over. Use only the listed linked step targets. Time is when they confirm; an empty link stops the move. A step listed with needsApproval runs only when its own approval covers the linked record; say so. A step listed with movesStock hands over or takes back something kept in stock, and its stock moves with it in the same confirmation: say so; nothing more is drafted for it. A step listed with asksKeeps goes between two stages in which the linked record cannot be booked: set keeps to true when the record still has it afterwards (made ready, then handed out by the same record; a repair that takes it in; a check it does itself), to false when it passes it on (a return into a check somebody else does). If the request does not say which, ask; leave keeps out for every other step. A step listed with press names what it acts on (the booked one, the day it was lost, the line it adds, or the action it takes back): copy press as listed. whenNothing goOn lets the action go on when a slip, a bill of lines or charges have nothing to do, only where listed (mayFindNothing). A step listed with above is on the record a line belongs to: its link is listed with it. A move does up to ten steps in the order they are added, all of them or none, except that a step the owner lets stay undone may be left out while everything else is done together, or none of it: draft one addLinkedStep for each, in the order the owner names, any Hand over or Return before a move of the same linked record. A step listed with acts (a slip, a record made from this one, an invoice draft from lines, the confirming person’s own clock) makes a draft or clocks that person, and by itself posts, issues or takes nothing: draft it with its operation and with link only where the listing names one, after a move listed in its onlyAfter if it has one; it runs after the moves. A list clocks the person in at most once, and out only before that. An entry of sets lets the move set one of its fields on that record: draft it with its operation and link and give setField with its fieldId and value, {kind: "today"} for a date that is to be the day the person confirms, or {kind: "fixed", value} with a listed optionId, true or false, a date as YYYY-MM-DD, or a text; never an amount or a quantity. An entry of posts (acts takeStock, issueBill or moveGoods) posts the slip or invoice an earlier step of the same move makes: draft it after that step with its operation, its madeBy and its link, only when the owner asks for it to be posted in the same press, and say that the person reads the same figures as before that button, needs its right, and that exactly those are posted or nothing. An entry of sets with madeBy sets a field of the record that step makes (such as the date of the invoice, when a taxed one is issued in the same press): give its madeBy and link too; it is written before that record is posted. Where an entry of sets lists days, a date of the new record (days.into) can take the day of a date of the record the move is on (days.from): give setField {fieldId, value: {kind: "field", fieldId}}. Entries of posts also list the moves of a record that an earlier step makes and the buttons that make the next record of it (acts moveMade and makeRecord): draft them in the order a person would press them, each with its madeBy; and what receives goods or sends them back (acts moveGoods). A step listed with posts receives, sends back or issues a record that is there: say that nothing is posted without a person. Other fields are set first, before the action itself; one addLinkedStep for each field; not on a linked record that the same list also hands over, takes back or moves with an approval. Only for a step listed with mayStayUndone, and only when the owner says that the action should go on when that record cannot be moved yet, set whenRefused goOn; say that a missing right still stops everything. A person always confirms, never a workflow or the assistant. To take off a listed step a move does today, give entity, action and remove true, with link, operation, fieldId and madeBy only where the listing names them. The same change kind makes a listed step open one record of a listed type, in the same confirmation ("when the unit comes back, open an inspection"): give entity, action and operation of the listed step and opens, with record (the type opened), link (its listed link back to the record of the step), bookedLink (its listed link to what came back, for a Return, or to what is booked, for a Confirm), copies (every required field needs one, only from the listed sources), lines (a listed key, its copies, and only with a listed choice and answer IDs to take just those lines, such as the failed ones) and moves (its listed first moves, in the order to try, for example the one that takes the unit out of service). If any part is refused the step is refused and nothing changes. A step opens one record, and an action with a step listed with acts opens none. To take it off give entity, action, operation and remove true.',
  },
  addRatePlanVersion: {
    input: member('addRatePlanVersion'),
    guidance:
      'Declare reusable period or usage pricing structure with named price slots. Choose a stable plan ID and version. Prices are published separately. Source attachment, invoice generation and issuing require their own capabilities. With more than one time rate, state the combination the business uses: prorate charges the longest rate that fits by its share (10 days at a weekly rate is 10/7 weeks), ladder charges whole longer blocks then shorter ones (capAtNextTier: never more than one more longer block), bestPrice the cheapest cover (three weeks at the month price when that costs less). When the business asks for hourly, daily, weekly and monthly prices and names no other way, put all of them in one time component, each with its own slot named hour, day, week, fourWeek or month, and leave combination out: that is the cheapest cover. With several time rates set pricingWindow to serviceTerm, with or without a month price, and tell the person: ' +
      PRICING_WINDOW_WORDS.serviceTerm +
      ' A price for a block of hours (80.00 for 4 hours) is one more price of that time component: rates.hourBlock with a slot of its own named hourBlock, and blockHours, a whole number from 2 to 23, how many hours it buys; it goes with the cheapest cover alone, never with partial, partialTime, ladder or prorate, and there is one such block in a rule. Tell the person: ' +
      HOUR_BLOCK_WORDS +
      ' Only when the business asks for new prices to count from the next month on, or for each month on its own: leave pricingWindow out with a month price, set it to fourWeek without one, and tell the person: ' +
      PRICING_WINDOW_WORDS.month +
      ' Whenever a week, 4 weeks or a month is charged by its share (combination prorate, partial or partialTime), also set partialBy to startedDays on that component and pricingWindow to serviceTerm, never a share of an hour or a day, and tell the person: ' +
      STARTED_DAYS_WORDS +
      ' A price per month and no shorter price always goes by the calendar: pricingWindow calendarMonth, and on the time component rates with month alone, partial {month: "prorate"} and partialBy "startedDays"; there is no other way for it, and it takes no minimumDuration. Tell the person: ' +
      PRICING_WINDOW_WORDS.calendarMonth +
      ' ' +
      CALENDAR_PRICE_WORDS.example +
      ' For several time prices the usual long price is fourWeek (28 days), before the calendar month, and with it the usual schedule is {kind: "fixedDays", days: 28, orWhen: "priceReached"}: invoice at least every 28 days, and as soon as the 28-day price is reached. Use orWhen only beside a fourWeek price; it needs serviceTerm, several time prices in the only time component, and no cap, minimum, discount, metered use or advance billing. A fee that is a percentage of the time charged (12 percent of the time) goes with it in the same plan: a slot {kind: "percentage", scale: 2} of its own and a component {kind: "percentage", stage: "afterCapBeforeTax", rate, base: {componentId: the time component, stage: "gross"}}, with timing {when: "arrears"} on the time component; the percentage itself is entered with the prices, 0 for a customer who is not charged it. When its line names a posting role, use the one of the time unless the person asks for another, and say that it then counts as the same income; when the invoice is taxed, ask for its own tax code, never copy the one of the time. It has no minimum or maximum, is never taken of another percentage and never of part of the time: say so when the person asks for one, and leave that fee out. Tell the person: ' +
      PRICE_REACHED_WORDS +
      ' When the business asks to be billed by calendar month, at the end of each month or on the first of the month, the schedule is {kind: "calendarMonth", boundaryMinutes: 0}, with one time price or several; {kind: "anniversary", months: 1} is every month from the start instead. Tell the person: ' +
      CALENDAR_MONTH_WORDS.cut +
      ' Say these only where the plan is so. With orWhen, instead of that: ' +
      CALENDAR_MONTH_WORDS.cutOrReached +
      ' With time billed in advance, instead of that: ' +
      CALENDAR_MONTH_WORDS.cutInAdvance +
      ' With a month price beside others, no cap and no ladder, when neither partial, partialTime nor the prorate combination charges a month pro rata and pricingWindow is month or serviceTerm: ' +
      CALENDAR_MONTH_WORDS.whole +
      ' With a month price beside others, charged by its share: ' +
      CALENDAR_MONTH_WORDS.shareDays +
      ' With a month price and pricingWindow fourWeek: ' +
      CALENDAR_MONTH_WORDS.within.fourWeek +
      ' With the cheapest combination, billed in arrears: ' +
      CALENDAR_MONTH_WORDS.together +
      ' A cap can be a multiple of a rate ({rate, times}). A fee charged per seat, desk or unit sets perQuantity.' +
      ' A fixed amount charged once beside the time (a delivery, a set-up) is a rate plan of its own: one fixed component with occurrence {kind: "oneOff", at: "serviceStart"} and schedule {kind: "onServiceEnd"}, which bills it at the end. When the business asks for it on the first invoice, or together with the rent whenever that is billed, the schedule is {kind: "onServiceEnd", orWith: "firstTimeBill"} instead; it is for such amounts only. Tell the person: ' +
      FIRST_TIME_BILL_WORDS,
  },
  addRecordType: {
    input: member('addRecordType'),
    hidden: ['companyAccessIndex'],
    guidance:
      'A new kind of record with its own list, page and form. For a new company-owned document priced from customer lists or the catalog, set companyOwnership to entityOwned and include pricedLines: {label: "Jobs", quantityLabel: "Hours"}. It adds customer, currency, pricing date, item lookup, quantity, automatic unit price and price evidence. Do not repeat those fields or add a second table for these lines. Extra line fields go in pricedLines.fields. The first field is its name and must be type "text". A choice field lists its options. Field types: number is a whole number; decimal is an exact number with a scale (digits after the point); money is an amount with a currency, either fixed (one code for every record, such as a CAD deposit) or stored (each record names its own: add a field of type currency and point the money field at it by fieldLabel); quantity is an exact amount in a unit with a scale (weight in kg, hours in h); longText is notes or a description in paragraphs. These kinds work on every record type listed as a field target, your own and built-in; on a built-in one the field is always optional, and stored money there needs a currency field added to that same record. A line field is declared with the table or added later using that table’s entity ID (see addLineTable). Use companyOwnership "entityOwned" for company-scoped documents or for links to a company-owned target. A later member of the same change set refers to it as northstar.app:entity.custom_<label in lowercase, punctuation and spaces replaced by underscores>. ' +
      PHASE_AS_RECORD_GUIDANCE,
  },
  addField: {
    input: member('addField'),
    hidden: ['screens'],
    guidance:
      'A new field on an existing record type, or on one created earlier in the change set. entity is a record type ID listed below. Field types: number is a whole number; decimal is an exact number with a scale (digits after the point); money is an amount with a currency, either fixed (one code for every record, such as a CAD deposit) or stored (each record names its own: add a field of type currency and point the money field at it by fieldLabel); quantity is an exact amount in a unit with a scale (weight in kg, hours in h); longText is notes or a description in paragraphs. These kinds work on every record type listed as a field target, your own and built-in; on a built-in one the field is always optional, and stored money there needs a currency field added to that same record. A price agreed with a customer is money, never a decimal: only money on a customer, item or location is kept from people who may not read price lists. A line field is declared with the table or added later using that table’s entity ID (see addLineTable).',
  },
  addChoice: {
    input: member('addChoice'),
    guidance: 'A new option on a listed choice field.',
  },
  addLineTable: {
    input: member('addLineTable'),
    guidance: `Add a named line table to a tenant record type. A header supports up to ${LINE_TABLE_LIMIT} distinct tables. The first table has entity ID <header ID>_lines and uses the document grid. Each further table uses <header ID>_<label slug> (lowercase words joined by underscores) and appears as a related list. Include a text field naming a row. Line fields may be decimal, money, quantity, longText or currency, like record fields; a line money field in the header currency is stored with fieldLabel naming the record (header) currency field, so every line of one record shares its currency. ${PHASE_AS_RECORD_GUIDANCE}`,
  },
  addLink: {
    input: member('addLink'),
    guidance:
      'A link from one record type, or from its lines, to another. From a record type listed below (an existing one may gain a link later; it must then be optional, and records saved before it keep it empty and cannot be given it yet), a record type created earlier in this same change set, or from the lines of a line table added earlier in this same change set (entity = the chosen line table ID from addLineTable; each line then links to one record, such as a unit or an item), to a listed linkable record type or to another record type of the change set. Optional unless required is true. A line carries at most four links.',
  },
  declareLifecycle: {
    input: member('declareLifecycle'),
    guidance:
      'Named states and actions on a tenant record type, or on its lines (entity = the chosen line table ID from addLineTable) when each line moves on its own; a line moves while its header is in a state with an action. Only when asked to count linked lines, set progress on the header. Select its lines’ required sourceLink to another line table, their decimal quantity and text unit fields, and apply and undo action labels from and back to the initial state. A stored cap names the source lines’ decimal quantity and text unit. A net cap names the earlier consuming record type in from, optionally subtracting another in minus. To give quantity back use reduce with the consuming record type in of. All must use the same source lines. Roles: success, attention, blocked, inProgress. from, to and initial are state labels. Set locked:true on a state only when the request says records must not be edited there (for example once approved): then neither the record nor its lines can be changed in it, by anybody. The initial state cannot be locked, and a locked state needs an action that leads on, or the role success or blocked when the record ends there. On a receipt with receiveStock, enteredUnits lets each line be entered in any unit: name the optional line fields the clerk fills (quantity, unit and, on a priced receipt, unitCost per that unit); receiveStock.unit and unitCost must then be optional fields, because only the conversion writes the stock unit and the cost per stock unit. receiveStock.trackingNumber names an optional text field of the line, such as Lot or serial, so an item followed by lot or serial number can be received; give the lines of every new receipt one. Set cancels:true on an action only when the request says that action means the record’s work will not go ahead (a cancellation); never because of its name alone. The owner sees it on the review card, which also suggests it for an unmarked action named like Cancel, Void, Withdraw or Abandon. A cancelling action always releases stock the record holds.',
  },
  extendLifecycle: {
    input: member('extendLifecycle'),
    guidance:
      'Grow an existing lifecycle: new states (appended) and new actions between states, by label. A new action that cancels the record has cancels:true; its states may be existing or new. Never rename, remove or reorder an existing state or action. At most twelve states in all. To say what an existing action means, send meanings alone (states and transitions empty): each names the action by its label and cancels:true when it cancels the record (its work will not go ahead), or cancels:false to take that back. Propose it only when the request says so, never from the action’s name alone. asks on a new action names fields and links of the record that the person fills in with it; mustFill, a part of asks, names those that have to be filled in. To say what an existing action asks for from today, send asking alone (states and transitions empty): each names the action by its label, with asks (everything it asks for from then on, also what it asks for already; an empty list when it is to ask for nothing) and mustFill. A link can be asked for once it may be changed later (declareLinkLater). What was filled in stays. A cancelling action always releases stock the record holds, even when a later action can reopen it; declining a request for it never releases; it is refused while the record still has an open booking. On a record type whose lines take stock, say in stock (lines = the lines table’s parent relation ID) what moves do to held stock: moves lists actions by label (an existing one or one this change adds) with does holds, releases or leaves; any action not listed keeps what it does now, and a new action not listed leaves held stock as it is. A new action into a step no action leaves must release. takeIn replaces the steps (labels) where Take works; beforeApproval replaces the take steps and hold actions allowed before an approval. waitsFrom names the step (its label) from which open lines wait for stock that comes in for nobody, so that it is held for the line made first; send it only when the request says so and the lines can be ordered for, or null to take it back: without it a draft or quote never takes stock. linesFollow says, with all three answers, what a line that is changed later does to its stock: held (stock held by a move follows the line), putBack (a line lowered below what was taken asks what goes back, and one yes does both; it needs part returns) and help (lines of the same record use each other’s spare held stock first); send it only when the request says so, and repeat what is chosen already. itemLater (true) lets a line be written in words alone, its item chosen later by a person; it is not taken back, so send it only when the request asks for exactly that. sets makes lines of another table of the record stand for a set: thing is their link to a parts list or an item, quantity their number, amount (optional) what they are sold for; their parts then stand on the lines that take stock and leave with them; null takes it off. stock may travel with new states and actions or with meanings, so one change carries the move and its answer. Publishing holds or releases nothing: each record’s next move follows the new rule. When a record with lines must stay editable after its first stage, send editableIn alone with the labels of the further stages; a stage no action leaves cannot be opened.',
  },
  requireApproval: {
    input: member('requireApproval'),
    guidance:
      "Put the approval block on (or, with required:false, take it off) for an existing record type, first-party included. Either one lifecycle action, by its label in action: the action then runs only after a person holding the new \"Approve <action>\" permission approves the record as it is now, and any later change to the record, its lines or its attachments voids the approval. Use argumentFields for the field IDs whose values the requester enters for review and the approved move writes. Or the record type's edits, with changes:true and whileIn naming the lifecycle states (never the first one) in which an edit needs an approval: there an edit is proposed and applied only when approved. For a line table, entity is the line table and whileIn names its header's states. The requester cannot approve their own request unless requesterMayDecide is true. To name who approves, set approver: {kind:'role', roleKey} for one of the application's staff roles (to name one person, name a role assigned to them alone); only a member of that role who holds the Approve permission through it decides. That role must already hold the Approve permission, the record type's view permission and, for an approval of edits, the permission to edit them (the approved edit is applied as its approver), so put the approval on first, then save the role with those permissions, then name it: three separate changes. When the record type's lines take stock, the approval also needs the steps where Take works: ask for them, and send one changeSet of requireApproval and extendLifecycle with stock (lines, takeIn, and beforeApproval only where the request allows Take before the approval). A record type shared between companies cannot name an approver. Use only a roleKey you were given or saved yourself. Sent again on an approval that is already on, with the same other settings, it changes only who approves. To say who approves from which amount, set amount and steps together instead of approver: steps is one to three of {above, approver} in rising order, above an amount with two decimals such as \"1000.00\" (exactly that amount needs nobody), approver {kind:'role', roleKey} or {kind:'owner'}; amount.fieldId is one stored amount of the record or a total of its own lines, left out for a purchase order's own total; amount.currencyCode only where records name their own currency. Not with approver, argumentFields, changes or requesterMayDecide. To ask only while a line of the record is above what was agreed (a price above the order, a quantity above what came), set lines, alone or together with amount and steps: relationId, checks (one to four of a listed figure, through and againstFieldId as listed for those lines, percent such as \"5\" and/or amount such as \"0.50\", as the person said them; together: true counts all lines that name the same record, also of other records; leave it out for a price, set it for a quantity; whenNone: 'ask' only when a line that names no such record must ask too; unitFieldId and againstUnitFieldId, one listed text on each side, when a person says which field holds the unit: a line in another unit is then not compared and asks) and approver, who lets such a line through. To ask by anything else (\"when the customer's country is not ours\", \"when the delivery is later than promised\", \"above 10,000 also the books\"), or several people one after the other for different reasons, set inOrder alone, in place of approver, amount, steps and lines: inOrder.steps is one to five of { approver, when }, in the order they are asked. when is one condition node as saveListView conditions, over the action's own record type: its field { kind: 'field', schemaVersion: 'v6', fieldId, select: 'value' } (a total of its own lines too, never its own stage: that is refused, for an action starts from one stage; to ask only when the record comes from a stage, put the approval on the action that starts there), a link { kind: 'link', schemaVersion: 'v6', relationId } that is filled in, or a field of the record a link names { kind: 'path', schemaVersion: 'v6', relationIds: [one relationId], fieldId } (the stage of that linked record too); another field may stand on the right. Leave when out for a step that is always asked. What cannot be told is asked, so never add a step for an empty value. withPrevious: true asks a step at the same time as the one before it. A yes covers the whole record, so any change asks again; set onlyWhatItReads: true on a step only when the person says that its yes stays when something else changes. inOrder.severalByOne: true only when the person says that one person may give several steps. An approval that has lines must be taken off first. The action may also be Issue of a document of the books, such as a supplier bill or an invoice: a draft nobody approved is then not owed and not paid. There an amount is the entered amount or the subtotal, never the total.",
  },
  declareJournalCostObject: {
    input: member('declareJournalCostObject'),
    guidance:
      'Let a company-owned record type collect costs, so each of its records shows its own profit and loss. Any number of record types can. A manual journal can name one of them: to bind it, choose a listed journal operationId, a single header or line scope and its relation ID (for a new optional link a tenant relation ID). For every other type, or when no journal is listed, send kind and entityId alone.',
  },
  declareOpenItemPosting: {
    input: OpenItemPostingChoiceSchema,
    guidance:
      'Set the counter role for one listed issuing type. Use only its offered roles. With line choice off, list only the default. With line choice on, choose at least two roles. For a lined invoice whose lines are earned over time (a subscription, a service term, a prepaid plan), set recognizeOverTime to endDate (each line gets a start and an end date) or periods (a start date and a number of months); for a lined credit note offered credit links, set creditsInvoiceRelationId to the offered link that names the invoice it credits; never compute schedules or amounts. For a lined bill marked as such, whose lines may be paid for several months at once (insurance, a licence, rent ahead), set spreadCosts to the asset role the cost waits in, prepaid_expense unless the author names other current assets; that role is then not one the lines may use. Amounts, sides and taxes are calculated at issue. To record each line against the job, project or other record its lines link to, set costObjectLink to one listed line link for that type. Where a company keeps several accounts of one kind and each line should say which one it goes to, set lineAccounts to true: a person then picks the account on the line by its number; never name an account yourself. A listed type that posts already takes it too, sent with exactly its listed roles and line choice and nothing else. Refuse a second posting, extra amounts or additional legs.',
  },
  addPostingRule: {
    input: member('addPostingRule'),
    guidance:
      'Make a listed record type post to the books when it takes a named step (a deposit kept, an internal transfer approved, any document no other posting covers). Name only listed IDs: the type, its post step and optional reverse step (transition IDs of its lifecycle), its required date and currency fields, optionally its line table relation. Each leg is a side, an account role (northstar.ledger:role.<name>, one of the listed rule roles; never an account, code or number) and an amount: a stored number field of the type (field), the sum of one line field (lineSum), a line field per line (scope line) or balance (at most one leg: what the others leave). Debits and credits must read the same amounts equally often, or use one balance leg. Never customer, supplier, retained earnings, clearing, rounding, inventory, cost of sales, tax or opening balance roles; for those return unsupported. A type that already has a rule takes replace true. No linked step, customer decision or capability may take its post or reverse step or move a record into or out of the posted state (the posting would be skipped); if the request needs one, return unsupported.',
  },
  endPostingRule: {
    input: member('endPostingRule'),
    guidance:
      'End the posting rule of a listed record type: its post step stops posting, its reverse step still reverses what it posted.',
  },
  declareCustomerLink: {
    input: CustomerLinkDrafterInput,
    guidance:
      'Allow one named contact to read one published update, or to approve or decline it. Choose a listed publication revision and stored recipient relation, a label and a lifetime of at most 24 hours. Only when the owner asks for the customer to approve or decline, also set approveOperationId and declineOperationId to two different moves listed for that publication; otherwise omit both. Only for such an approve or decline link, and only when the owner names a number of days, set maximumLifetimeDays (1 to 14) beside the hours; it takes their place. For a link to read, or to approve or decline, and only when the owner says for how many days the customer can still read it, set readableDays (1 to 90), never fewer than the days to answer. To ask the contact to upload files instead, omit revisionId and the moves and set fieldId to a listed files field and categoryIds to 1 to 4 of its listed customer categories, with a recipient relation listed for it.',
  },
  declareDocumentMatch: {
    input: member('declareDocumentMatch'),
    guidance:
      "Check a listed matchable document's prices against its order (and, for goods, its delivery) to the cent. A price difference beyond the owner's tolerance holds the document for approval. Name only IDs listed for that document type: its line quantity, unit price and optional discount and unit fields; one order link with that order line's unit price, quantity, optional discount and unit fields, its parentRelationId and a header currency field; optionally one progress link as the delivery with a delivery unit cost and header currency field; a decider. Use priceBasis order unless a delivery unit cost is named. Never compute prices, tolerances or variances yourself. For any other record type return unsupported.",
  },
  declareDocumentTax: {
    input: member('declareDocumentTax'),
    guidance:
      'Charge sales tax (GST, HST, VAT, sales or input tax) on a listed taxable document type. It adds a "Tax code" on each line (a code of the tax catalog; Issue stops at a line without one), a "Tax" total on the document that the platform assesses and writes at issue from the catalog rates, optionally a "Tax point" date (taxPoint) and line exemption fields (lineExemptions). Never compute tax or rates yourself. A credit-side document sets taxPoint true, except one that takes back lines of an invoice: that one and its invoice are turned on together, one declareDocumentTax each in one changeSet, without taxPoint. A credit for goods sent back goes with its supplier bill the same way. printedTax, on a supplier bill only, lets a person type the tax as the bill prints it, within a limit in cents: set it only with a limit the person said, never choose one. lineCodes names the tax code of a listed charge or button only when the person said that code; never choose one. When the person wants the code to depend on the place or the kind of line, set rules on the invoice and give each listed charge or button a kind instead of a code, in the words the person uses; the rules themselves are entered on the Sales tax page, never by you. Only for the taxable document types listed below; for any other record type return unsupported. Needs no other member.',
  },
  arrangeLayout: {
    input: member('arrangeLayout'),
    guidance:
      "Add, reorder, hide or rename columns of a listed list, or list the added fields a listed form shows up front (upFront). For a list, order, hide and relabel use that list's field IDs; include an available hidden field in order to show it; at most 16 visible columns.",
  },
  saveListView: {
    input: member('saveListView'),
    guidance:
      'A tab on a list from Saved view targets: columns in order including the required record title, sort by at most three sortable columns, filter by at most three of: a declared filter value, a choice or Status value listed under that list (value is the option ID or its exact label), or { field, viewer: "linkedRecord" } for a link listed as mine ("only my jobs"), or { link, field, values, except } for a stage or choice listed as Linked: only the rows whose linked record has one of the values, or with except: true all rows but those ("open tasks, without those of jobs still in Draft"; a row without a link then stays). To go by days, numbers, amounts, choices or what is filled in, set conditions: one node, as the conditionOnRecord trigger line states them, over the operands listed as Condition value under that list (copy the operand as listed; it goes on the left), and with one operand more on the right: { kind: "today", schemaVersion: "v6", of: "day" | "week" | "month", add } is the first day of that day, week or month of the company, moved by add of them. "Late" is all of: due lessThan today add 0, and what is left greaterThan the literal decimal 0 with its currency. "More than 30 days ago" is lessThan today add -30. "This month" is greaterThanOrEqual month add 0 and lessThan month add 1. Empty is not of required. An amount is compared with a literal in its own listed currency. "Mine" narrows the list for everyone who opens it; it is not a permission. If someone asks to let people see only their own records, say a view only narrows and cannot restrict who may open the list, and offer a mine view instead; if no worker link is listed for the list, propose addLink to People first. A column listed as a figure is worked out by an engine: name it in columns like any other, sort by it when it says sortable. To show what each row has been charged so far, name the figure Charge so far; when it is not listed, say a price rule that drafts onto an invoice must be added to that record type first. Use empty arrays for no sort or no filters. A list of its own, whose rows an engine works out ("a list of what is late"): give the ID of the source as surface, listLabel for its name, filters [], and this view as its first; a further view of it is one more saveListView whose surface is its page. listLabel on such a list renames it. To change a saved view give view, the ID of the view as listed, and say everything it should have; to take it off give view and off: true with its label and columns. totals: column IDs listed as Can be added up, shown under the rows. To tell a person something ("tell the technician when a job is ready", "tell her when it is overdue") give tells, the words, on a view whose filters hold the listed mine link of that person, or whose conditions ask a figure for an answer about the person looking ("Waits for you"), with the stage or conditions that say when; people read it on a list over the source of what you are told. It sends nothing outside and never tells anybody else. fileDates makes the view a file a person downloads for another program, such as the list of payments for the bank: columns in the order that program wants, and how it writes a day, one of the listed forms. Take the columns, their order and the form from the request, never from what you know of a bank; ask when they are not given. fileLayout, only beside fileDates, is for a program that wants more than a CSV: each lists the places of one record (a column of the view, a fixed text, recordNumber, rowNumber), first and last the places of a first and a last row (count, sum or digitSum of a column, fileNumber, day), each with width, fill and side; separator where a sign stands between the places, else every place needs a width; sideBySide puts several records in one row, fillRows adds rows up to a multiple. fileOnce: true keeps each record to one file at a time and gives the files numbers: propose it whenever money is paid by the file. Never invent a width or a text: ask for the description of the file.',
  },
  addMetricCard: {
    input: member('addMetricCard'),
    guidance:
      'A card on Today from Metric card targets. Omit sumField to count rows; omit view for the default list view.',
  },
  declareLineFill: {
    input: DRAFTER_SELECTION_SCHEMAS.declareLineFill,
    guidance:
      "Fill a record's lines from the lines of a record it links to, times a quantity: a work order from its parts list. Or a quote from a kit, a job from a template. Choose one listed line fill offer (its link, lines and source lines), the quantity field, optionally the batch field (how many one source makes), the fields to copy (multiply: true only for a listed number; a listed amount, such as a price, is copied only where both sides have the same currency, else left empty and said) and the states where the button is offered. append: true adds after the lines a record already has (the same source once until it changes); roundUp: true rounds multiplied numbers up to whole units (bolts, sheets). A person reviews the lines before they are added; the copy does not follow later changes to the source.",
  },
  addValidation: {
    input: DRAFTER_SELECTION_SCHEMAS.addValidation,
    guidance:
      'Guard create and changes to watched fields of a record type listed under validation. For a literal bound give limit as a string; for compareFields give operator and otherFieldId (a listed total may be otherFieldId); use relationId only for a listed related field. With action (a listed action) a number check or compareFields stops that action instead of a save, and fieldId may be a listed total. For check atLeastOne ("a machine needs a serial or a plate") give fieldIds, two or more listed fields, the first also as fieldId; leave out a field that is always required. For check whenThen give then, and when unless it always holds, from the listed facts of the record type: {kind: "choice", field, options}, {kind: "link", link, is: "filled" | "empty"}, {kind: "field", field, is}, {kind: "linkedStage", link, stages} or {kind: "yes", field, link?}, IDs only; "For a customer needs a customer, for ourselves must have none" is two rules, and "required only when" is one with then filled. A linked stage only where stageOnSave is true. For anything else check formula with formula as text, as in Excel, that answers yes where the record may be saved: "AND([Start] < [End], LEN([Code]) = 8)"; only when told that no example was found give passes and refused, the values of the fields it reads by field ID. message is shown when saving; with whenThen leave it out unless the person gave a sentence. Needs its own draft.',
  },
  guardMove: {
    input: DRAFTER_SELECTION_SCHEMAS.guardMove,
    guidance:
      'Make an action of a record type wait until the record it links to is in a stage ("Start on Assembly waits for the linked Fabrication to be Done"), from the Move rule targets: entity, one of its listed actions, one of its listed links, and stage IDs listed for that link. Every action into the same stage waits too (only textGiven, numberGiven and wordsAgreed, below, are for their own action alone). If no record is linked the action is refused, unless whenEmpty is allow: then a record that links to none is not affected (use it when the link is optional). For a listed record type marked booked, notBooked true (with no link or states) looks at its own bookings instead: "Send to repair on Fleet unit while a booking waits". With notBooked, nobodyHas true also looks at everything else that has it now, such as a check or a repair ("Sell only what is free and at home"); for a type marked stock, stockLeaves sale or adjustment says which slip takes it out of stock, only when the person said so: the action itself moves no stock. otherwise refuse (the default) stops the action; otherwise warn shows the person what was found before they confirm, and lets them go ahead (with a link it needs whenEmpty allow). For a listed record type with lines that carry answers, linesIn (lines, field, answers by their labels, optional when: a listed yes/no field, so only lines marked yes count) makes the action wait until those lines have a good answer, and names the lines that do not; a record without lines is refused too unless whenNone is allow; stays true, where the list says it can stay so, also refuses to add or reopen an unfinished line once the record is finished. partsTaken true waits until everything the lines ask for was taken from stock, clocksStopped true until nobody is clocked in on the record, partsBack true until nothing taken from stock is still out ("Cancel a job only when its parts are back"), and partsBilled true until nothing taken and still out is missing from an issued invoice; each only where the target lists it. ' +
      RECORD_FACT_GUIDANCE +
      ' ' +
      CREDIT_LIMIT_GUIDANCE +
      ' ' +
      BILLS_PAID_GUIDANCE +
      ' With whenEmpty, notBooked, linesIn, partsTaken, clocksStopped, partsBack, partsBilled, linkedHereIn, countedInFull, textGiven, numberGiven, wordsAgreed, hasLine, noOther, linkedHas, planHolds, creditLimit, billsPaid or warn there is no own message. One condition per draft. Or make the action wait for a signature on the record itself ("Accept waits until the customer has signed"): give signature, one of the signature slots listed for that record type, and no link, states, whenEmpty, notBooked or otherwise warn; from the stage that action leads to, the record can then no longer be edited. filesGiven with a listed files field makes the action need a file there ("In order needs a photo"), with nothing else to wait for and no warning. Omit message unless the person gave their own sentence. ' +
      ASKED_WHEN_GUIDANCE +
      ' Needs its own draft.',
  },
  addCalculatedDisplayField: {
    input: DRAFTER_SELECTION_SCHEMAS.addCalculatedDisplayField,
    guidance:
      'Show an exact decimal value on a record page from the calculated display targets. Include listSurfaceId only when both fields are on that list. Needs its own draft.',
  },
  addDerivedValue: {
    input: member('addDerivedValue'),
    guidance: `${DERIVED_VALUE_DRAFTER_GUIDANCE} ${SPOKEN_FORMULA_GUIDANCE}`,
  },
  // BOM-3a: lines can contain another list of the same record type.
  declareStructure: {
    input: member('declareStructure'),
    guidance: STRUCTURE_DRAFTER_GUIDANCE,
    // `lines` is an object in another kind's member: one key, one type.
    hidden: ['lines', 'rollUp'],
  },
  addRecordTemplateBindingRevision: {
    input: z.strictObject({
      kind: z.literal('addRecordTemplateBindingRevision'),
      templateBinding: TemplateBindingChoicesSchema,
    }),
    guidance:
      'Choose a listed company-owned collection, its context and fields for a versioned record template.',
  },
  addReportRevision: {
    input: DRAFTER_SELECTION_SCHEMAS.addReportRevision,
    guidance:
      'Group a listed report source by its offered field IDs and count records or sum an offered measure. Enable CSV only when requested. Add a chart output only when requested: bars for any groups, line when the one group is a calendar dimension, stacked for a count or sum by exactly two groups (a bar for each first one, divided by the second), or heat for a shaded grid of exactly two groups; its measureId is one of the measures of the report, and the report has no columns and no subtotals. Use a listed active report ID when editing or retiring it. A calendar dimension groups an offered date by day, week (Monday) or month; an age dimension puts the days from the business date back to an offered date into ordered, contiguous bands (first band open below, last open above) with an absentLabel such as "No due date". A field of a linked record is chosen by its offered fieldId and via (the relation IDs listed for it). To group by the record itself, use a link dimension with its title fieldId and a single relation ID in via. An invoice drafted by billing is grouped by the record it came from through its offered “Raised from” link; to group by a link of that record, give both IDs in via. Money of papers leaves void ones out; set voidPapers to counted only when the owner asks to count them. A report on the books or on stock reads a listed source of an engine (sourceReports.sources): give listSurfaceId of one of sourceReports.hosts, the list it stands beside, and engine instead of choices, with its sourceId and column IDs. keep says which rows count: where is a condition as in a saved view, over { kind: "engine", schemaVersion: "v6", valueId: a listed column ID } (a choice by its option ID; one of several is any of equal); rows either lists columns (by) or sorts into named lines (lines) by conditions, first line that fits first, with rest naming what fits none; a sum line adds other lines. Set against to true to sort a movement by the other lines of its entry, such as money by what it was for. balance shows a start and an end; compare sets another period beside it. papers makes a paper for each record of the first column, which then is a listed column of kind record: layout is the template ID of a listed reportRow template of that record type (draft that first), least leaves out records whose figure (its place, from 0) is smaller than an amount, with its currency where the money can be in several. Where a source says that every report must say something in chosen, give the answer the owner named; never pick one yourself: ask which, in the words of the source. To set two sources side by side (ours and theirs, planned and done, sold and cost) add beside to the choices, with rows by one to three columns and nothing of sums, compare or balance: ours and theirs name the two sides, sourceId and keep are those of the second, on says for each row column which of its columns it meets (a day with a day, by: month if asked; a record with the same record by itself; else words, a record then by: code, or by: name where it has no code), pairs says for each figure which of its figures stands against it, with the names of what is asked for: difference (first less second), ofOurs, ofTheirs (percents). turned shows income of the books as positive. missingIsNothing only when the owner says that a missing row counts as 0; differs for only what differs; turns when units differ. For margin set the posted lines of income beside the posted lines of cost by the column of a declared mark, never of an account. On a line source (grain line), count lines, or count distinct parents with distinctTargets via the parent relation; never sum, average, min or max a field reached through via. min, max and average take an offered number or date of the source itself; distinctCount takes any offered field. Bind an approved named measure with kind approved, its measureId and contractDigest.',
  },
  addMeasureRevision: {
    input: DRAFTER_SELECTION_SCHEMAS.addMeasureRevision,
    guidance:
      'A named measure on a listed report source ("Invoiced rent"): one operator over an offered field, filters if wanted. Draft status trial first; the owner approves the trialled measure later with status approved and the same measureId and no operator. Retire with status retired. Needs its own draft.',
  },
  addPresentationRevision: {
    input: PresentationDraftSchema,
    guidance:
      'Colour cells or whole rows of a listed list by a condition, size its columns, or set its density. Say the condition in when: one node, as the conditionOnRecord trigger line states them, over the listed values as {kind: "field", fieldId, select: "value"}, compared with a literal or with another listed value of the same type (a choice or status by its option label; a day as a fixed date, never today). Rules are judged in order and the earliest rule that holds wins on each cell or row, so list a narrower band before a wider one; an edited rule keeps its place and a new rule goes last. Tones: blocked for danger or red, attention for warning or amber, success for good or green, inProgress for active, neutral for none. reason is the short word shown, such as "Low stock". A row target colours the whole row; a cell target colours cellFieldId (default fieldId). A column that holds a percentage (a whole or decimal number, 0 to 100) may set bar: percent to show as a small bar beside its number. The listed current rules and sizes are kept unless named in remove or replaceCurrent is set. On a record page (listed with page) set labels for where its field names stand (above, beside, or standard to follow the application), fields for widths, lineTables for the order, hiding and widths of line columns, buttons for purpose, icon and place, menus for named drop-downs, rules to hide or disable (grey out) a part while a condition holds, and tones on a field, section, button, line or lineCell named by part; Rules change what people see, never what they may do: for a real restriction draft a validation or a permission instead, and say so. Keep a page tidy: unless the request says where each button goes, leave the one or two most used in sight (at bar, one of them purpose main) and put the others in a drop-down with a short plain name (menus, then at menu with that name) or in the page\'s "…" (at menu without a name). A careful button (purpose danger) goes in a menu unless asked otherwise. On rows leave row out, so the first two show and the rest fold into "…"; set row only when the request says so. A button listed with opens true opens its pop-up wherever it is, and only such a button (or edit) may stand at rows; at field with opens true makes the field\'s own value open it, and onForm true also puts it in the "…" of the edit form. nextSteps says what the page marks as the next step at a stage (page.stages): up to four buttons of page.buttons or page.listButtons, the first that the person may press counts; an empty list means nothing comes next; a stage without buttons is worked out by the page again. A button with makes true may set goesTo: made, so a person stands on the record it made. Give when, not fieldId with operator. Free colours, positions in pixels, flashing, CSS and linked records are unsupported.',
  },
  addPopupActionRevision: {
    input: z.strictObject({
      kind: z.literal('addPopupActionRevision'),
      button: PopupCommandSchema,
    }),
    guidance:
      'Add a secondary record button using an offered Task and its input bindings. Use entry to ask the person, constant to supply a fixed value, or record to supply a field ID. Keep all inputs of an existing Task. An option with "act" is an action of an engine; the line of that act says once what it does and what it asks: keep all its inputs, in the order the person wants them asked; an input may carry label, the company\'s own words for it; title and yes word its page and its yes; a constant for a choice, a record or a company is what it is called, and asked lets the person still change it; an input marked pick, with source entry, may carry pick when the person wants it chosen from a list and not typed: list is one of the named lists, column the name of the column whose text is the answer, beside a column shown with it, and then only what is on that list is taken. Such a button gives nobody a right. An option with everyPage may stand on every page at once: say everyPage true then. A listed list takes a button over its ticked rows: one action on several rows with one yes. Give option, label, inputs [] and ticked: action is one of its listed actions; together all does every row or none, together each does each row by itself and names a refused one; askOnce lists fields typed once for all rows, askInRow fields typed in each row; addUp is a listed number that the page adds up. scan, only when the person wants a scan to start the button: on page, where the record that was scanned answers the input named in fills; or on record, when a record of the type of its page is scanned on any page (anyPage) or opened by a tag or a QR code (link), and with when only those that meet the condition. A scan opens the button and never says yes. To change or retire a button there, repeat its actionId and predecessor.',
  },
  // CHANGE-KIND-SCAFFOLD-1: derived from each kind's descriptor.
  ...drafterKindEntries(
    inRegistryOrder(CHANGE_KINDS, [
      calendarView,
      resourceRowsView,
      timelineView,
      bookingSet,
      boardView,
    ]),
  ),
  addLayoutRevision: {
    input: DRAFTER_SELECTION_SCHEMAS.addLayoutRevision,
    guidance:
      'Arrange a listed page or form: a section, a field, or a part that shows what the system knows of a record (costs, time, what is due, linked records). By listed IDs: create a section (label), rename a member, move a field to a destination section, or move a member up or down. On a create or edit form, hideFill removes the "Fill from file" button and showFill brings it back; askSameName makes the form say, when it is saved, whether a record that is called the same is there already (it stops nothing: the person saves again), and skipSameName takes that off. showWhen shows an optional field (member) only while when holds: one condition node, as the conditionOnRecord trigger line states them, that another field of the same create or edit form (one listed under answers, as {kind: "field", fieldId, select: "value"}) is equal to one listed value (true or false for a yes or no), or any of several of them; null shows the field always again. Use it for "only ask for X when Y": it arranges the form and is no check. Set it on both the create and the edit form. On a detail layout a part shows what the system knows of the record: addPart with part, changePart and removePart with member. A part has a label (its title), entries (each a listed source ID, show as sentence, table or figures, and columns by listed column IDs in the order they are read, each with a label only when the person wants another word) and when, only if the person says when it shows: one condition node, as the conditionOnRecord trigger line states them, over the values listed for that layout as {kind: "field", fieldId, select: "value"} (null shows it always). An entry is a listed engine source, page:facts (fields of the record), page:figures, or the lines or linked records listed as page:lines/... and page:linked/.... ways, only when the person speaks of the links under an entry, lists the listed ways to keep in their order, each with a label only for another word; an empty list takes them all off. changePart says all entries again, in full. rename, up and down take a part too.',
  },
  addDateTimeField: {
    input: member('addDateTimeField'),
    guidance:
      'A date-and-time field (an instant with its time zone) on a tenant record type or on its lines. For lines (each its own start or end) recordTypeId is the chosen line table ID from addLineTable; the type may be one created earlier in the change set. target is {kind: "tenantRecordType", recordTypeId: the entity ID}; fieldId is northstar.app:field.custom_<record type local>_<label in lowercase with underscores>.',
  },
  addAddressField: {
    input: DRAFTER_SELECTION_SCHEMAS.addAddressField,
    guidance:
      'A postal address field (with a map pin when placed). It stands on a listed record type, or on one created earlier in the change set. Not on line tables.',
  },
  addMapPlacement: {
    input: DRAFTER_SELECTION_SCHEMAS.addMapPlacement,
    guidance:
      "Show an Address field's map on its record page. addressField is a listed Address field ID or the label of an addAddressField earlier in the change set; surface and sectionId default to the record page section holding the field.",
  },
  addMapViewRevision: {
    input: DRAFTER_SELECTION_SCHEMAS.addMapViewRevision,
    guidance: MAP_VIEW_DRAFTER_GUIDANCE,
  },
  addDocumentField: {
    input: DRAFTER_SELECTION_SCHEMAS.addDocumentField,
    guidance:
      'A files field (attachments: PDF, pictures, Word, Excel or text). It stands on a record type listed under files targets, or on one created earlier in the change set. maxCount defaults to 1; categories name internal upload categories. accepted is "images" for pictures only (JPEG, PNG; shown as a photo square), default "files" (PDF, JPEG, PNG). With type "signature": a signature slot on a record type listed under signature targets: the contact named on the record signs one generated document by typing their name and confirming with a passkey. template is a listed revision ID and signer a listed contact link ID of that record type (each may be left out when only one is listed); consentText is the plain-text agreement the signer accepts; write it for the business, at least 20 characters. It drafts the slot and its sign link together; the platform picks the consent revision.',
  },
  amendSignatureConsent: {
    input: DRAFTER_SELECTION_SCHEMAS.amendSignatureConsent,
    guidance:
      'Change the consent wording of a listed signature slot. slot is its field ID or label; entity is its record type when two record types have a slot of that name. The platform picks the next revision. consentTitle and locale default to the current ones; signatures already given keep their revision.',
  },
  addDocumentTemplateRevision: {
    input: DocumentTemplateDraftSchema,
    guidance:
      'A printable document (quote, invoice, work order), a label with its code, or a paper for each report row. Create or change it on a record type listed under document template targets. To change one, name its listed template ID in templateEdit.template and give only what changes: addFields or removeFields (or fields for the full order) from the listed header fields, heading, text, table (a listed line table and 1 to 6 of its columns; null removes it), linked (a listed relation of records that link here, 1 to 6 of their columns, an order, a sum, the stages to leave out when the person names some, and one listed table under each), under (header fields and worked-out figures printed after the tables, such as the total the record shows), currencyField, format, pageNumbers; A header field or a column may also be a field of a linked record, such as the customer’s name: write link>field or link>link>field from the listed links. An amount in the header is printed in words with @en after it (field@en), as on a cheque; set currencyField too, so that its currency is said. everything omitted stays as it is. To create one, also give label, documentKind and identityField (the issued number). Text is plain text, never markup. A template that customer links publish is changed in Customize, not drafted.',
  },
  retireDocumentTemplate: {
    input: DocumentTemplateRetireDraftSchema,
    guidance:
      'Stop using a listed active document template (templateId). Issued documents keep their copies. A template that customer links publish is retired in Customize, not drafted.',
  },
  addUploadCategory: {
    input: DRAFTER_SELECTION_SCHEMAS.addUploadCategory,
    guidance:
      'A new internal upload category on a listed files field (filesField: its ID). accepted is "images" for pictures only, default "files".',
  },
  declareOpenItem: {
    input: DeclareOpenItemSchema.omit({ buttons: true }),
    guidance:
      'Make a company-owned record type you built a document a counterparty owes or is owed: an invoice, bill, payment or credit note. An invoice, bill or fee note is side debit, a payment, receipt or credit note side credit; receivable for customers, payable for suppliers. It needs, earlier in the change set or already built: a required link to the counterparty (counterparty: its relation ID northstar.app:relation.custom_<record type local>_<link label local>), a currency field, a text number field, money fields Subtotal, Total, Applied and Balance on that currency, a lifecycle with Draft, Open, Partially settled, Settled and Void and the actions Issue (Draft to Open) and optionally Void (Open to Void), and either a line table with a money amount (lines: {relation: northstar.app:relation.custom_<record type local>_lines_parent, amountField}) or an entered money amount (amountField). Field IDs are northstar.app:field.custom_<record type local>_<label local>, line fields northstar.app:field.custom_<record type local>_lines_<label local>, states northstar.app:state.custom_<record type local>_<state label local>, actions northstar.app:transition.custom_<record type local>_<action label local>. numbering.prefix is the number prefix in capitals, such as INV. The number and figures are written only when issued and paid. People can mark an issued customer document as sent; give sending "notMarked" only when the person wants that left out, or "marked" for a supplier document they do send.',
  },
  declareOpenItemApplication: {
    input: member('declareOpenItemApplication'),
    guidance:
      "A record type that moves an amount between two documents, such as a payment or a credit applied to an invoice. source is its required link to the credit-side document, target its required link to the debit-side document of the same direction. Declare both documents with declareOpenItem earlier. amountField is a decimal field at the documents' scale. Only the platform writes these records.",
  },
  narrowPermission: {
    input: member('narrowPermission'),
    guidance:
      "Remove the named role's grant for one listed action. With own (true), and the action that edits the lines of a record type, the role keeps its rights but changes, removes and chooses the item only on lines it made itself. Needs its own draft.",
  },
  unNarrowPermission: {
    input: member('unNarrowPermission'),
    guidance:
      'Remove an existing restriction for exactly a listed role key and action. Needs its own draft.',
  },
  // ROLE-PUBLISH-SIGNED-1: the same change the signed-in Builder composes.
  saveStaffRole: {
    input: member('saveStaffRole'),
    guidance:
      'A company staff role made of listed application permission IDs (role.applicationPermissions), with a lower-case hyphenated roleKey and a label. A new roleKey adds a role; the roleKey of an existing role made of selected permissions replaces its selection. Only permissions the author holds are accepted, never staff management or all permissions. Set role.sharedNames to true only when the person asks that the role sees the names of items, contacts, locations, tax codes or price lists, which every company shares: it shows the name, code or number and unit of the shared types whose read permission the role also lists (contacts then include the customers of every company), and never credit limits, costs, prices, addresses, phone numbers or notes; record types the owner built, and their line tables, stay hidden, so never set it for those; leave it out otherwise, and keep it when changing a role that has it. Set role.choices, sorted, only to what the person asks for in so many words, and keep the ones a role has: customers (customers and suppliers, credit limit and hold included), items, locations (the whole shared record, without costs and without fields the company added), takeStock (takes and puts back stock without being shown its cost), openFiles, addFiles (needs openFiles), makePapers (makes and opens the PDF of records of which the role may read everything on the paper), sendPapers (sends customers such a PDF by email or by a link, after a yes of that person each time; needs makePapers), ownResult (the result of the one shop, department or place that names the person; it needs person in declareResultMark), reportFigures (figures in reports over records the role may read), addParties (adds customers and suppliers for its own company and corrects the name, contact text and address of one that no other company uses; needs customers; never a limit, terms or a tax code), prepareMonth (books the due costs of the month and prepares the bank match of its own company, never completes or closes anything), holdErasing (presses “Do not erase” on records it reads), closeMonth (closes the books of its own company through a day, never opens them again; needs the right to read the posted books), readBank (reads the bank lists and matches nothing), seeCompany (opens the page of its own company, with the statements it may read), app (the role is for an app: it reads, and asks a person for each act it names: to make, change or move a record of one company; no other choice but appAlone: it does by itself what needs no person, and appShared: it reads whole lists all companies share). Leave role.choices out otherwise; when one could be meant, name it in your answer instead of setting it. Nobody holds the role until an owner assigns it. Needs its own draft.',
  },
  saveWorkflow: {
    input: WorkflowDrafterInputSchema,
    guidance:
      'An automation that runs when its trigger fires, written as a TypeScript function body with fixtures. A trigger is a record of a listed type being created, moving into a listed state or reaching a date, a condition on its own fields turning true, or a clock. Only when workflow declarations are given below.',
  },
  // SANDBOXED-LOGIC-1: the same member the Customize form saves.
  saveLogicBlock: {
    // COMPANY-RULES-1: a calculation, or CODE-READ-1 a query; the assistant
    // writes no rule yet.
    input: z.strictObject({
      kind: z.literal('saveLogicBlock'),
      block: AuthoredLogicBlockSchema,
    }),
    guidance:
      "A calculation, a question across records, or a view drawn your own way (a yard plan), that no setting, list or report can do. A calculation (special rates, minimum durations, customer discounts, a condition, proposed lines) has declared inputs and outputs (integer, text, boolean, date, or rows of those columns; money is an integer in minor units, never a fraction), a plain-language description, a TypeScript body that is ONLY the statements inside `function compute(input: Input): Output { ... }` and returns the outputs, and one to sixteen examples (input -> expected output) that must pass. The body cannot use Date, Math.random, globalThis, Function, eval, Promise or any I/O; it can only return values. Saving the same logicBlockId again is its next version. Write its ring in the same step: what the calculation states about itself, and the system holds it to that at every run. ring.reads: the field IDs its uses read, sorted; ring.needs: those of its inputs that are not optional, sorted (each is marked as needed on every form); ring.answers: for every output {kind: 'oneOf', values}, {kind: 'between', least, most}, {kind: 'yesNo'}, {kind: 'day'} or {kind: 'text', most, empty: true where it may be empty}, as narrow as the code really is; ring.refuses: for every no {reason: the port of its guard, or what the text output ring.reasonPort says, says: the sentence the person reads, helps: {kind: 'change', fieldIds: fields it reads} or {kind: 'act', actId}}; ring.asksYes: false. A calculation that reads a value computed from the record's lines may not set a value the lines read, nor one a formula reads together with a linked record's value. It never reads the record's state. Once a document is issued or posted, a write whose calculation would change a value it was issued or posted from is refused. With looksUp the same block is a QUERY: it looks records up and gives a list, for a question across records that no list, saved view, report or calculated field can answer. Try those first; when one of them can do it, draft that instead, and say in the description why they could not. A query has no uses and changes nothing. looksUp.reads names, for each rows input (port), one list from 'Lists a query can read' (from {kind: 'records', queryId: its list}) or listed rows of the platform's own (from {kind: 'source'}), a column for each of that input's columns (key, of a listed field or link ID, decimals exactly as listed; as 'label' for the words of a choice, 'title' for what a linked record is called, 'currency' beside an amount, 'moment' for a date with its time; or itself true for the record), only for a choice that must hold (of, value: a listed choice) or a link to a record the reader names (of, ask), and most (at most 2000 rows a list, 5000 together; more is refused, so narrow). A column that may be empty is optional in its input. Every other input is a question in looksUp.asks (port, start: today, a value, or empty when it is optional; fixed true when nobody is asked, as for today; recordOf a type for a question that is a record). looksUp.gives has kind 'rows', the port of the one rows output, row (what one row is, in words), columns (each output column and what it is: text, date, yesNo, count with its unit, quantity with unit and decimals, money with currency and decimals, or record with typeId, whose value is a record ID it was handed), and standsFor, the record column a row opens. Never write a record's ID anywhere. The examples are INVENTED: never a name, amount or ID of a real record. A DRAWING is the same block with `draws` and no `uses`: the view of a list drawn in the company's own way (a plan of the yard, a wall of the week). First try the general blocks: a saved view, colour rules, a board, a calendar, a map; draw only what they cannot show, and say which you tried and why they do not do. draws names surfaceId and viewId (no viewId only for a list without saved views), rows (the key of the one rows input), columns ({port, columnId, decimals for a number, hidden}), today (a date input) and height {narrow, wide} of small, medium, large, long, veryLong. The rows input has the column record (text, not optional) and one optional column for each port: text gives what the list shows and is always right; integer, date and boolean only for such fields. hidden names a boolean column of rows (not optional) that is true where the value is kept from the person looking: draw \"not shown\" there, never empty; without hidden that person gets the table. The one output has type picture: return { children, rules }. A part is { tag, class, style, attributes, record, children }; record is row.record and makes the part open it; links do not nest. Text is a string among the children. Only the listed tags, attributes and styles compile; there is no script, form, picture file, address, id or var(). rules give a class its style, also when hover, dark, narrow, wide or print. A place without a row reads \"nothing you can see here\", never \"free\"; never tell two states apart by colour alone. An example's output for the picture is {links: [record values in order], texts: [words it shows]}. At most 500 rows and 5000 parts. Invent every name and value in examples; never copy a record, and never write a record's ID. To change a drawing listed below, save its logicBlockId again.",
  },
  changeSet: {
    input: z.strictObject({
      kind: z.literal('changeSet'),
      patches: z
        .array(
          z.strictObject({ kind: z.enum(CUSTOMIZATION_CHANGE_MEMBER_KINDS) }),
        )
        .min(2)
        .max(MAX_CUSTOMIZATION_CHANGE_PATCHES),
      // SHARED-RECORD-TYPE-1: the same "use an existing record type" choice
      // the Customize screen sends; resolved before drafting.
      reuse: RecordTypeReuseListSchema.optional(),
    }),
    guidance: `Two to ${String(MAX_CUSTOMIZATION_CHANGE_PATCHES)} members, each one of ${CUSTOMIZATION_CHANGE_MEMBER_KINDS.join(', ')}, in dependency order, reviewed and approved together. Do not nest change sets. When a record type the set adds already exists under the same label, propose reuse: use the existing record type (entity is its listed ID) or keep both under another label; the owner sees the mapping in the preview.`,
  },
} as const satisfies Partial<Record<CustomizationPatchKind, DrafterKind>>;

/** Kinds the drafter does not emit yet, each dated and named. */
export const DRAFTER_EXCEPTIONS: Readonly<
  Partial<Record<CustomizationPatchKind, DrafterException>>
> = Object.freeze({
  declareItemFlow: {
    since: '2026-12-11',
    owner: 'BOM-6b PLAN-READ',
    reason:
      'BOM-5 lands the member applied by hand (the typed change through the Customize service; the Customize screen has no form for it and only names it in the change list); its form and the choice draft over listed record types with lines, their Item links, number fields and lifecycle states come with the planner that reads flows, so the model never names an ID it was not offered (design §8).',
  },
  addTimeEntries: {
    since: '2026-12-08',
    owner: 'TIME-CLOCK slice 3',
    reason:
      'TIME-CLOCK slice 1 lands the member through the Customize screen ("Add to this record type: Time entries"); slice 3 adds the choice draft {entityId, label?} over listed company-owned record types you built, so the model never names an ID it was not offered and never ids (design §5.5).',
  },
  addWorkLog: {
    since: '2026-12-08',
    owner: 'WORK-LOG slice 4',
    reason:
      'WORK-LOG slice 1 lands the member through the Customize screen ("Add to this record type: Work log"); slice 4 adds the choice draft {entityId, label?, categories?, writers?} over listed company-owned record types you built, so the model never names an ID it was not offered and never ids (design §5.4).',
  },
  setTimeClockRules: {
    since: '2026-12-08',
    owner: 'TIME-CLOCK slice 3',
    reason:
      'TIME-CLOCK slice 1 lands the member through Settings -> Time rules and with the first time block; slice 3 adds the choice draft {overlap, flagOpenAfterHours, selfCorrect} with the values the compiler admits by then (design §5.5).',
  },
  removeCompanyRule: {
    since: '2026-12-23',
    owner: 'COMPANY-RULES-1 slice 4',
    reason:
      'A company rule is written and taken off by the platform team until slice 4, which brings the assistant and the signed-in form for both.',
  },
  retireSignatureSlot: {
    since: '2026-12-06',
    owner: 'SIGN-SLOT-CUSTOMIZE slice 4',
    reason:
      'Retiring is a form action a person confirms (design note 5.3); S4 decides whether the drafter offers it and deletes this entry.',
  },
});

export type DrafterKindName = keyof typeof DRAFTER_KINDS;
export const DRAFTER_KIND_NAMES = Object.freeze(
  Object.keys(DRAFTER_KINDS) as DrafterKindName[],
);

/** Kinds that may appear inside a change set (the member kinds the drafter covers). */
export const DRAFTER_MEMBER_KINDS = Object.freeze(
  DRAFTER_KIND_NAMES.filter((kind) =>
    (CUSTOMIZATION_CHANGE_MEMBER_KINDS as readonly string[]).includes(kind),
  ),
);

// ---------------------------------------------------------------- generation

type Json = Record<string, unknown>;

const NODE_INSIDE = {
  type: 'object',
  description: 'condition: one more node of these kinds',
};
function jsonSchema(schema: z.ZodType): Json {
  const out = z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'any',
    // X4-CONDITION-TRIGGERS: a condition's nested nodes are stated once, in
    // the conditionOnRecord trigger line; the patch parser still checks every
    // node against the member's own schema.
    override: (context) => {
      // OUTSIDE-1-A1: with lines the same nodes would be written out at each
      // depth, a line's again within each of them: once is enough here too.
      if ((context.zodSchema as unknown) === AskedWhenSchema) {
        for (const node of (context.jsonSchema.oneOf ?? []) as Json[]) {
          const inner = node.properties as Json;
          if ('term' in inner) inner.term = NODE_INSIDE;
          if ('terms' in inner)
            inner.terms = { ...(inner.terms as Json), items: NODE_INSIDE };
        }
        return;
      }
      // SMART-LIST-1: the one language of conditions has the same nodes.
      if (
        (context.zodSchema as unknown) !== ConditionPredicateSchema &&
        (context.zodSchema as unknown) !== ConditionSchema
      )
        return;
      for (const key of Object.keys(context.jsonSchema))
        delete (context.jsonSchema as Json)[key];
      Object.assign(context.jsonSchema, {
        type: 'object',
        description:
          'condition: one node as the conditionOnRecord trigger line states',
      });
    },
  }) as Json;
  delete out.$schema;
  return out;
}

const CANONICAL_ID_PATTERN = '^[a-z][a-z0-9]*(?:\\.';

/** A provider may refuse Unicode property escapes; ID patterns are stated in words. */
function sanitize(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(sanitize);
  if (!node || typeof node !== 'object') return node;
  const out: Json = {};
  for (const [key, value] of Object.entries(node as Json)) {
    if (
      key === 'pattern' &&
      typeof value === 'string' &&
      (value.includes('\\p') || value.startsWith(CANONICAL_ID_PATTERN))
    )
      continue;
    out[key] = sanitize(value);
  }
  return out;
}

function typeText(node: Json): string {
  if ('const' in node) return JSON.stringify(node.const);
  if (node.description === 'ID') return 'ID';
  if (node.format === 'uuid') return 'UUID';
  if (Array.isArray(node.enum))
    return node.enum.map((value) => JSON.stringify(value)).join('|');
  // A discriminated union (schedules, slots, components, combination rules)
  // renders oneOf, so the drafter sees each variant's keys, not "value".
  for (const variants of [node.anyOf, node.oneOf])
    if (Array.isArray(variants))
      return (variants as Json[]).map(typeText).join(' or ');
  switch (node.type) {
    case 'string': {
      if (
        typeof node.pattern === 'string' &&
        node.pattern.startsWith(CANONICAL_ID_PATTERN)
      )
        return 'ID';
      const pattern =
        typeof node.pattern === 'string' && !node.pattern.includes('\\p')
          ? ` matching ${node.pattern}`
          : '';
      const max =
        typeof node.maxLength === 'number'
          ? ` (at most ${String(node.maxLength)} chars)`
          : '';
      return `text${pattern}${pattern ? '' : max}`;
    }
    case 'integer':
    case 'number': {
      const range =
        typeof node.minimum === 'number' && typeof node.maximum === 'number'
          ? ` ${String(node.minimum)}-${String(node.maximum)}`
          : '';
      return `number${range}`;
    }
    case 'boolean':
      return 'true|false';
    case 'array': {
      const items = node.items ? typeText(node.items as Json) : 'value';
      const min = typeof node.minItems === 'number' ? node.minItems : 0;
      const max = typeof node.maxItems === 'number' ? node.maxItems : null;
      const count =
        max === null
          ? min
            ? ` (at least ${String(min)})`
            : ''
          : ` (${String(min)} to ${String(max)})`;
      return `[${items}]${count}`;
    }
    case 'object': {
      const properties = (node.properties ?? {}) as Record<string, Json>;
      const required = new Set((node.required ?? []) as string[]);
      const keys = Object.entries(properties).map(
        ([key, value]) =>
          `${key}${required.has(key) ? '' : '?'}: ${typeText(value)}`,
      );
      return keys.length ? `{${keys.join(', ')}}` : 'object';
    }
    default:
      return 'value';
  }
}

/** One line per kind: its keys and their types, then its guidance. */
export function describeDrafterKind(kind: DrafterKindName): string {
  return describeDrafterSpec(kind, DRAFTER_KINDS[kind]);
}

/** One kind's full description from its table entry (also for a simulated kind). */
export function describeDrafterSpec(kind: string, spec: DrafterKind): string {
  const schema = jsonSchema(spec.input);
  const properties = (schema.properties ?? {}) as Record<string, Json>;
  const required = new Set((schema.required ?? []) as string[]);
  const keys = Object.entries(properties)
    .filter(([key]) => key !== 'kind' && !spec.hidden?.includes(key))
    .map(
      ([key, value]) =>
        `${key}${required.has(key) ? '' : '?'}: ${typeText(value)}`,
    );
  return `- ${kind} {kind, ${keys.join(', ')}}: ${spec.guidance}`;
}

export function drafterKindLines(
  kinds: readonly DrafterKindName[] = DRAFTER_KIND_NAMES,
): readonly string[] {
  return kinds.map(describeDrafterKind);
}

// ------------------------------------------------- the catalog (DRAFT-BUDGET-1)

/** The second stage's answer asking for kinds it was not offered. */
export const NEED_KINDS = 'needKinds' as const;
/** At most this many kinds are chosen for one request (stage 1). */
export const MAX_CHOSEN_DRAFTER_KINDS = 12;
const MAX_PURPOSE_LENGTH = 160;

/**
 * Kinds a request can be drafted with, as the first drafting stage chooses
 * them: every covered kind but changeSet (grouping follows from choosing
 * several kinds).
 */
export const DRAFTER_CATALOG_KINDS = Object.freeze(
  DRAFTER_KIND_NAMES.filter((kind) => kind !== 'changeSet'),
);

/** A kind's one-line purpose: the first sentence of its own guidance. */
export function drafterKindPurpose(spec: DrafterKind): string {
  const guidance = spec.guidance;
  const first = /^(.+?[.!?])(?:\s|$)/su.exec(guidance)?.[1] ?? guidance;
  const short =
    first.length > MAX_PURPOSE_LENGTH
      ? `${first.slice(0, MAX_PURPOSE_LENGTH - 1)}…`
      : first;
  // The catalog line starts with the kind's name already.
  return short.replace(/^Use \w+ (?=when |for |to )/u, '');
}

/**
 * The compact catalog the first stage reads: one line per kind, a name and a
 * purpose, generated from the same table as the full descriptions. Its size
 * grows by one short line per new member, never by a member's schema.
 */
export function drafterCatalogLines(
  table: Readonly<Record<string, DrafterKind>> = DRAFTER_KINDS,
): readonly string[] {
  return Object.entries(table)
    .filter(([kind]) => kind !== 'changeSet')
    .map(([kind, spec]) => `- ${kind}: ${drafterKindPurpose(spec)}`);
}

export function isDrafterKind(kind: unknown): kind is DrafterKindName {
  return (
    typeof kind === 'string' &&
    (DRAFTER_KIND_NAMES as readonly string[]).includes(kind)
  );
}

/**
 * The kinds one drafted tool input uses: its own kind and, for a change set,
 * each member's. `unsupported` uses none. Unknown kinds are returned as
 * written so the caller can refuse them.
 */
export function drafterKindsOf(input: unknown): readonly string[] {
  const kind = (input as { kind?: unknown } | null)?.kind;
  if (typeof kind !== 'string' || kind === 'unsupported') return [];
  const patches = (input as { patches?: unknown }).patches;
  const members =
    kind === 'changeSet' && Array.isArray(patches)
      ? patches.map((member) => (member as { kind?: unknown } | null)?.kind)
      : [];
  return [
    ...new Set([
      kind,
      ...members.map((member) =>
        typeof member === 'string' ? member : String(member),
      ),
    ]),
  ];
}

/**
 * The kinds the second stage is offered for a chosen set: the chosen kinds,
 * plus changeSet when any of them may be a change-set member.
 */
export function offeredDrafterKinds(
  chosen: readonly DrafterKindName[],
): readonly DrafterKindName[] {
  const set = new Set<DrafterKindName>(chosen);
  if (chosen.some((kind) => DRAFTER_MEMBER_KINDS.includes(kind)))
    set.add('changeSet');
  return DRAFTER_KIND_NAMES.filter((kind) => set.has(kind));
}

function merge(schemas: readonly Json[]): Record<string, unknown> {
  const byKey = new Map<string, Map<string, unknown>>();
  for (const schema of schemas) {
    const properties = (schema.properties ?? {}) as Record<string, unknown>;
    for (const [key, value] of Object.entries(properties)) {
      if (key === 'kind') continue;
      const variants = byKey.get(key) ?? new Map<string, unknown>();
      variants.set(JSON.stringify(value), value);
      byKey.set(key, variants);
    }
  }
  return Object.fromEntries(
    [...byKey].map(([key, variants]) => [
      key,
      variants.size === 1
        ? [...variants.values()][0]
        : { anyOf: [...variants.values()] },
    ]),
  );
}

/**
 * The drafting tool's input schema: one flat object (a provider needs a
 * top-level object) whose properties are the union of every covered kind's
 * keys, generated from the same schemas as the descriptions.
 */
export function drafterToolSchema(
  kinds: readonly DrafterKindName[] = DRAFTER_KIND_NAMES,
  /** Kinds not offered that the model may ask for instead (kind "needKinds"). */
  askable: readonly DrafterKindName[] = [],
  /** Change-set selections with listed choices (offeredChangeSetSelections). */
  selections: Readonly<
    Partial<Record<ChangeSetSelectionKind, readonly [string, ...string[]]>>
  > = {},
): Readonly<Record<string, unknown>> {
  const selection = kinds.includes('changeSet')
    ? changeSetSelectionSchema(selections)
    : undefined;
  const schemaOf = (kind: DrafterKindName) => {
    const spec: DrafterKind = DRAFTER_KINDS[kind];
    const schema = sanitize(jsonSchema(spec.input)) as Json;
    const properties = { ...((schema.properties ?? {}) as Json) };
    for (const key of spec.hidden ?? []) delete properties[key];
    return { ...schema, properties };
  };
  const memberKinds = DRAFTER_MEMBER_KINDS.filter((kind) =>
    kinds.includes(kind),
  );
  const memberSchema = {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: [...memberKinds] },
      ...merge(memberKinds.map(schemaOf)),
    },
    required: ['kind'],
  };
  const top = kinds.filter((kind) => kind !== 'changeSet').map(schemaOf);
  return Object.freeze({
    type: 'object',
    properties: {
      kind: {
        type: 'string',
        enum: [
          ...kinds,
          'unsupported',
          ...(askable.length ? [NEED_KINDS] : []),
        ],
      },
      ...merge(top),
      ...(kinds.includes('changeSet') && memberKinds.length
        ? {
            patches: {
              type: 'array',
              items: memberSchema,
              minItems: 2,
              maxItems: MAX_CUSTOMIZATION_CHANGE_PATCHES,
            },
            reuse: sanitize(jsonSchema(RecordTypeReuseListSchema)),
          }
        : {}),
      ...(selection ? { selection: sanitize(jsonSchema(selection)) } : {}),
      missingCapability: { type: 'string' },
      ...(askable.length
        ? {
            needKinds: {
              type: 'array',
              items: { type: 'string', enum: [...askable] },
              minItems: 1,
            },
          }
        : {}),
    },
    required: ['kind'],
  });
}

// The manual settlement builder checks length before trimming.
const settlementName = z.string().max(80).trim().min(1);
const numberPrefix = z
  .string()
  .regex(/^[A-Z][A-Z0-9]{0,7}$/u)
  .meta({ description: 'A number prefix in capitals, such as JOB' });

/**
 * AI-NEW-RECORD-1: every choice of the signed-in Builder's form "New record
 * with lines", in the form's own words. The first listed choice is the record
 * type the form was opened on; the others are the links the author may read.
 */
const linkedDocumentInput = ([, ...links]: readonly [string, ...string[]]) => {
  const link = z.strictObject({
    target: z
      .enum(links as [string, ...string[]])
      .meta({ description: 'A listed record type ID' }),
    label: settlementName,
  });
  const linked = {
    headerReference: link
      .optional()
      .meta({ description: 'A required link on each record, e.g. Customer' }),
    reference: link
      .optional()
      .meta({ description: 'A required link on each line, e.g. Item' }),
  };
  return z.strictObject({
    kind: z.literal('linkedDocument'),
    label: settlementName.meta({ description: 'The new record type' }),
    // With no readable record type the two links are not offered at all.
    ...(links.length ? linked : ({} as typeof linked)),
    linesLabel: settlementName.meta({ description: 'The line table' }),
    valueLabel: settlementName.meta({
      description: 'The main field of each line, e.g. Quantity',
    }),
    valueType: z.enum(STAFF_LINE_VALUE_TYPES),
    columns: z
      .array(
        z.strictObject({
          label: settlementName,
          format: z.enum(STAFF_LINE_FORMATS),
        }),
      )
      .max(3)
      .optional()
      .meta({ description: 'Up to three more required line fields' }),
    timeEntries: z.boolean().optional(),
    stock: z.enum(['take', 'valued', ...STAFF_STOCK_PLANS]).optional(),
    enteredUnits: z.boolean().optional(),
    stockLimitLabel: settlementName.optional(),
    progressLabel: settlementName.optional(),
    progressBaseUnit: z.boolean().optional(),
    progressRateLabel: settlementName.optional(),
    openApproval: z.boolean().optional(),
    partReturns: z.boolean().optional(),
    recordCost: z.boolean().optional(),
    invoice: z
      .strictObject({
        label: settlementName,
        amountLabel: settlementName.meta({
          description: 'The label of one money column',
        }),
        prefix: numberPrefix,
        stages: z
          .array(z.enum(PLANNED_STAGE_LABELS))
          .min(1)
          .max(PLANNED_STAGE_LABELS.length)
          .optional()
          .meta({
            description:
              'Only when asked: bill lines only while the record is in one of these; left out, in every stage except Cancelled',
          }),
        receipt: z
          .strictObject({
            label: settlementName,
            prefix: numberPrefix,
            applicationLabel: settlementName,
          })
          .optional()
          .meta({ description: 'The customer payment for this invoice' }),
      })
      .optional(),
  });
};

/** AI-NEW-RECORD-1: what the form would post for the same choices. */
export interface LinkedDocumentProposal {
  readonly label: string;
  readonly fieldType: StaffLineValueType;
  readonly document: LinkedDocumentChoice;
}
export function linkedDocumentProposal(
  selection: z.infer<ReturnType<typeof linkedDocumentInput>>,
): LinkedDocumentProposal {
  const {
    kind: _kind,
    label,
    valueType,
    stock,
    columns,
    timeEntries,
    enteredUnits,
    progressBaseUnit,
    openApproval,
    partReturns,
    recordCost,
    headerReference,
    reference,
    stockLimitLabel,
    progressLabel,
    progressRateLabel,
    invoice,
    ...names
  } = selection;
  void _kind;
  // An unticked box or an empty control is absent, as when it is posted.
  return {
    label,
    fieldType: valueType,
    document: {
      ...names,
      ...(columns?.length && { columns }),
      ...(headerReference && { headerReference }),
      ...(reference && { reference }),
      ...(stock === 'take' && { stock: true as const }),
      ...(stock === 'valued' && { stock: 'withCost' as const }),
      ...(isStaffStockPlan(stock) && { stock }),
      ...(stockLimitLabel && { stockLimitLabel }),
      ...(progressLabel && { progressLabel }),
      ...(progressRateLabel && { progressRateLabel }),
      ...(progressBaseUnit && { progressBaseUnit: true as const }),
      ...(enteredUnits && { enteredUnits: true as const }),
      ...(openApproval && { openApproval: true as const }),
      ...(partReturns && { partReturns: true as const }),
      ...(recordCost && { recordCost: true as const }),
      ...(timeEntries && { timeEntries: true as const }),
      ...(invoice && {
        invoice: {
          label: invoice.label,
          amountLabel: invoice.amountLabel,
          prefix: invoice.prefix,
          ...(invoice.stages && {
            stages: PLANNED_STAGE_LABELS.filter((label) =>
              invoice.stages!.includes(label),
            ),
          }),
          ...(invoice.receipt && { receipt: invoice.receipt }),
        },
      }),
    },
  };
}

/**
 * BUILDER-REFUND-CHOICE-1: a change set may be drafted as one typed
 * selection instead of raw members. The drafter rebuilds the members from
 * the selection with the same builder Customize uses, so the model names
 * only a listed choice and its own words. Each entry is offered only when
 * the caller's targets list a choice for it; add an entry to add a selection.
 */
const additionPrefix = z
  .string()
  .regex(/^[A-Z][A-Z0-9]{0,7}$/u)
  .meta({ description: 'A number prefix in capitals, each one different' });
export const CHANGE_SET_SELECTIONS = {
  customerCreditRefund: {
    /** The listed choices this selection draws on, or none (not offered). */
    choices: (targets: {
      customerCreditRefunds?: readonly { credit: string }[];
    }) => (targets.customerCreditRefunds ?? []).map((choice) => choice.credit),
    input: (credits: readonly [string, ...string[]]) =>
      z.strictObject({
        kind: z.literal('customerCreditRefund'),
        credit: z
          .enum(credits)
          .meta({ description: 'A listed refundable customer credit ID' }),
        label: name.meta({ description: 'The new refund record type' }),
        applicationLabel: name.meta({
          description: 'The new record type applying the credit to the refund',
        }),
        prefix: z
          .string()
          .regex(/^[A-Z][A-Z0-9]{0,7}$/u)
          .meta({
            description: 'Refund number prefix in capitals, such as RF',
          }),
      }),
    guidance:
      'To refund a customer their available credit in cash, draft {kind: "changeSet", selection: {kind: "customerCreditRefund", credit, label, applicationLabel, prefix}} with no patches: credit is a listed refundable customer credit ID, label names the new refund record type, applicationLabel the record type that applies the credit to it, prefix its number prefix. Issuing a refund debits the customer’s receivable and credits cash; nothing is paid by drafting it. Never void a payment to refund it.',
  },
  // DEPOSIT-HOLD-1: the refund's builder with the record the money is held
  // for. The reader checks heldFor against this author's own list.
  customerCreditHold: {
    choices: (targets: {
      customerCreditRefunds?: readonly { credit: string }[];
      heldMoneyTargets?: readonly unknown[];
    }) =>
      targets.heldMoneyTargets?.length
        ? (targets.customerCreditRefunds ?? []).map((choice) => choice.credit)
        : [],
    input: (credits: readonly [string, ...string[]]) =>
      z.strictObject({
        kind: z.literal('customerCreditHold'),
        credit: z.enum(credits).meta({
          description: 'A listed customer credit ID the money is taken from',
        }),
        heldFor: z.string().min(1).max(180).meta({
          description: 'A listed record type ID money can be held for',
        }),
        label: name.meta({ description: 'The new held-money record type' }),
        applicationLabel: name.meta({
          description: 'The new record type applying the credit to the hold',
        }),
        prefix: z
          .string()
          .regex(/^[A-Z][A-Z0-9]{0,7}$/u)
          .meta({
            description: 'Held-money number prefix in capitals, such as HM',
          }),
      }),
    guidance:
      'To hold money received from a customer against a record (a deposit owed back, never income), draft {kind: "changeSet", selection: {kind: "customerCreditHold", credit, heldFor, label, applicationLabel, prefix}} with no patches: credit is a listed customer credit ID, heldFor a listed record type ID, label names the new held-money record type, applicationLabel the record type that applies the credit to it, prefix its number prefix. Issuing a hold debits the customer’s receivable and credits a liability. To give the money back or use it on an invoice, a person releases the applied amount and voids the hold, then refunds or applies the credit. Nothing is held by drafting it.',
  },
  // BILL-CONTROL-1: the same builder for money paid to a supplier.
  supplierMoney: {
    choices: (targets: { supplierMoney?: readonly { credit: string }[] }) =>
      (targets.supplierMoney ?? []).map((choice) => choice.credit),
    input: (credits: readonly [string, ...string[]]) =>
      z.strictObject({
        kind: z.literal('supplierMoney'),
        credit: z.enum(credits).meta({
          description: 'A listed supplier payment or supplier credit ID',
        }),
        standsOn: z.enum(PAID_AHEAD_ROLES).optional().meta({
          description:
            'The account money paid in advance stands on; absent when the supplier pays it back',
        }),
        label: name.meta({ description: 'The new record type' }),
        applicationLabel: name.meta({
          description: 'The new record type using the payment on it',
        }),
        prefix: z
          .string()
          .regex(/^[A-Z][A-Z0-9]{0,7}$/u)
          .meta({ description: 'Its number prefix in capitals, such as PA' }),
      }),
    guidance:
      'To show money paid to a supplier before the bill as paid in advance, draft {kind: "changeSet", selection: {kind: "supplierMoney", credit, standsOn, label, applicationLabel, prefix}} with no patches: credit is a listed payment, standsOn the account it stands on. Take standsOn only from the request: which account is right is the accountant’s decision, so if the request names none, report unsupported and ask for it. For money the supplier pays back leave standsOn out: it comes in on cash. A person releases the amount and applies the payment to the bill, in part or whole. Nothing is paid or booked by drafting it.',
  },
  supplierSettlement: {
    choices: (targets: {
      supplierSettlements?: readonly { target: string }[];
    }) => (targets.supplierSettlements ?? []).map((choice) => choice.target),
    input: (suppliers: readonly [string, ...string[]]) =>
      z.strictObject({
        kind: z.literal('supplierSettlement'),
        target: z
          .enum(suppliers)
          .meta({ description: 'A listed supplier record type ID' }),
        label: settlementName.meta({
          description: 'The new supplier bill record type',
        }),
        prefix: z
          .string()
          .regex(/^[A-Z][A-Z0-9]{0,7}$/u)
          .meta({ description: 'Bill number prefix in capitals, such as SB' }),
        paymentLabel: settlementName.meta({
          description: 'The new supplier payment record type',
        }),
        paymentPrefix: z
          .string()
          .regex(/^[A-Z][A-Z0-9]{0,7}$/u)
          .meta({
            description: 'Payment number prefix in capitals, unlike the bill',
          }),
        applicationLabel: settlementName.meta({
          description: 'The new record type applying a payment to a bill',
        }),
      }),
    guidance:
      'To set up supplier bills and payments, draft {kind: "changeSet", selection: {kind: "supplierSettlement", target, label, prefix, paymentLabel, paymentPrefix, applicationLabel}} with no patches: target is a listed supplier record type ID, label and prefix name the bill type and its number prefix, paymentLabel and paymentPrefix the payment type, applicationLabel the type that applies a payment to a bill. A bill credits the payable and a payment debits it; nothing is posted by drafting it, and no order, receipt or stock is inferred.',
  },
  /**
   * BANK-RECONCILIATION-1: the customer receipt the Customize form builds
   * (draftCustomerReceipt): received money is debited to undeposited funds,
   * where a bank deposit (the company page's Deposit receipts) takes it.
   */
  customerReceipt: {
    choices: (targets: { customerReceipts?: readonly { target: string }[] }) =>
      (targets.customerReceipts ?? []).map((choice) => choice.target),
    input: (invoices: readonly [string, ...string[]]) =>
      z.strictObject({
        kind: z.literal('customerReceipt'),
        target: z
          .enum(invoices)
          .meta({ description: 'A listed customer invoice record type ID' }),
        label: settlementName.meta({
          description: 'The new customer receipt record type',
        }),
        prefix: z
          .string()
          .regex(/^[A-Z][A-Z0-9]{0,7}$/u)
          .meta({
            description: 'Receipt number prefix in capitals, such as RC',
          }),
        applicationLabel: settlementName.meta({
          description: 'The new record type applying a receipt to an invoice',
        }),
        goesTo: z.literal('bank').optional().meta({
          description:
            'Only when this money lands in the bank by itself, such as a transfer; leave it out when a person takes it to the bank',
        }),
      }),
    guidance:
      'To record customer payments that are later deposited to the bank, draft {kind: "changeSet", selection: {kind: "customerReceipt", target, label, prefix, applicationLabel, goesTo?}} with no patches: target is a listed customer invoice record type ID, label and prefix name the receipt type and its number prefix, applicationLabel the type that applies a receipt to an invoice. A receipt credits the receivable and debits undeposited funds; the money reaches the bank account only when a person deposits it (Deposit receipts), and is then reconciled against the bank statement. For a way of paying that lands in the bank by itself (a transfer), add goesTo: "bank": that receipt type debits the bank account and never waits for a deposit. Nothing is posted or deposited by drafting it.',
  },
  /** OWNER-PURCHASE-2: the credit note the Customize form builds. */
  creditNote: {
    choices: (targets: { creditNotes?: readonly { target: string }[] }) =>
      (targets.creditNotes ?? []).map((choice) => choice.target),
    input: (documents: readonly [string, ...string[]]) =>
      z.strictObject({
        kind: z.literal('creditNote'),
        target: z
          .enum(documents)
          .meta({ description: 'A listed bill or invoice record type ID' }),
        label: settlementName.meta({
          description: 'The new credit note record type',
        }),
        prefix: z
          .string()
          .regex(/^[A-Z][A-Z0-9]{0,7}$/u)
          .meta({
            description: 'Credit number prefix in capitals, such as SC',
          }),
        applicationLabel: settlementName.meta({
          description: 'The new record type applying a credit to the document',
        }),
        creditRole: z
          .enum([
            ...STAFF_CREDIT_ROLES.payable
              .filter((choice) => choice.role !== CREDIT_INVOICE_LINES)
              .map((choice) => choice.role),
            ...STAFF_CREDIT_ROLES.receivable.map((choice) => choice.role),
          ])
          .meta({
            description:
              'The account the credit goes against: expense or other_expense for a payable document, revenue or discounts_given for a receivable one, credit.written_off to write off what a customer will never pay (credit.written_off_any_cost when the company wants to name an Expense account for it too), or credit.invoice_lines to take back chosen lines of one invoice or bill, each on the account its line was billed to. purchase_price_variance only for a payable type listed with goods, when the credit is for goods that went back to the supplier',
          }),
      }),
    guidance:
      'To record what a supplier or customer agreed to take off an open bill or invoice, draft {kind: "changeSet", selection: {kind: "creditNote", target, label, prefix, applicationLabel, creditRole}} with no patches: target is a listed bill or invoice record type ID (an invoice type whose revenue is recognized over months is never listed: report unsupported for it), label and prefix name the credit type and its number prefix, applicationLabel the type that applies a credit to the document, creditRole the account the credit goes against, which the author must have named (ask when the request does not say). For a credit that takes back chosen lines or part of an issued invoice or bill, creditRole is northstar.openitem:credit.invoice_lines: each line then names the line it takes back, never above what was billed less earlier credits, and lowers the account that line was billed to. Prefer it where the lines of the document choose their account. When the credit is for goods that went back to the supplier and the target lists goods, creditRole is northstar.ledger:role.purchase_price_variance: each credit then names the return, its lines and quantities; report unsupported when the target lists no goods. A credit moves no stock and no money, changes no stock cost and calculates no tax. Nothing is posted by drafting it.',
  },
  /**
   * BUILDER-EXISTING-1: the Customize form "Add to <record type>"
   * (draftRecordAdditions). The reader checks the boxes against the type's
   * own offers; the form is where the author changes and saves them.
   */
  recordAdditions: {
    choices: (targets: { recordAdditions?: readonly { entityId: string }[] }) =>
      (targets.recordAdditions ?? []).map((choice) => choice.entityId),
    input: (types: readonly [string, ...string[]]) =>
      z.strictObject({
        kind: z.literal('recordAdditions'),
        target: z
          .enum(types)
          .meta({ description: 'A listed existing record type ID' }),
        timeEntries: z.literal(true).optional(),
        recordCost: z.literal(true).optional(),
        partReturns: z.literal(true).optional(),
        returnCredit: z.literal(true).optional(),
        orderedOn: z
          .strictObject({
            recordType: z.string().meta({
              description: 'A listed order type ID of that record type',
            }),
            expected: z.literal(true).optional(),
          })
          .optional(),
        direct: z
          .strictObject({
            address: z.string().meta({
              description:
                'A listed text field of that record type that holds the address to deliver to',
            }),
          })
          .optional(),
        goodsBack: z
          .strictObject({
            label: settlementName.meta({
              description: 'The new record type that sends goods back',
            }),
            againLabel: settlementName.meta({
              description:
                'The new record type that takes goods of a billed return in again',
            }),
          })
          .optional(),
        finishedGoods: z
          .strictObject({
            label: settlementName.meta({
              description: 'The new record type that puts goods into stock',
            }),
            undoLabel: settlementName.meta({
              description: 'The new record type that takes them out again',
            }),
            makes: z
              .strictObject({
                item: z.string().meta({
                  description: 'The listed item link of that type',
                }),
                quantity: z.string().meta({
                  description: 'The listed number that goes with it',
                }),
              })
              .optional()
              .meta({
                description:
                  'What the record makes and how many; left out, the change adds both to it',
              }),
          })
          .optional(),
        invoice: z
          .strictObject({
            label: settlementName.meta({
              description: 'The new customer invoice record type',
            }),
            prefix: additionPrefix,
            amount: z
              .string()
              .meta({ description: 'A listed amount ID of that type' }),
            customer: z
              .string()
              .meta({ description: 'The customer ID listed with it' }),
            stages: z.array(settlementName).min(1).max(12).optional().meta({
              description:
                'Only when asked: listed stage labels to bill in; left out, every stage except a cancelled one',
            }),
            receipt: z
              .strictObject({
                label: settlementName.meta({
                  description: 'The new customer payment record type',
                }),
                prefix: additionPrefix,
                applicationLabel: settlementName.meta({
                  description:
                    'The new record type applying a payment to an invoice',
                }),
              })
              .optional(),
          })
          .optional(),
      }),
    guidance:
      'To let people clock in and out on a record type that exists already, record the cost of taken stock on it, let part of a slip come back (partReturns), offer a filled-in credit note draft for billed goods that came back (returnCredit; it issues nothing), let what its lines are short of be ordered for them (orderedOn: a listed order type as recordType, with expected true for a date the order is expected on), or bill its lines on a customer invoice, draft {kind: "changeSet", selection: {kind: "recordAdditions", target, timeEntries, recordCost, partReturns, returnCredit, orderedOn, invoice}} with no patches: target is a listed record type ID; send true only for a listed box the request asks for; invoice names a new invoice type, its number prefix, a listed amount and customer pair, only when the request says in which stages to bill, stages (listed stage labels; left out, every stage except a cancelled one) and, when payments are asked for, receipt with the payment type, its own prefix and the type that applies it. A box listed as together cannot be drafted alone. Records that exist already keep everything stored on them. To let the supplier deliver what is ordered for its lines straight to the customer, send only direct with a listed address field, on a type that lists it; it orders and receives nothing by itself. To let goods of an arrival go back to the supplier, send only goodsBack with two new names, on a type that lists it; nothing else goes with it. To let what a record makes go into stock at what it cost (the parts taken for it and the supplier bills that name it), send only finishedGoods with two new names, on a type that lists it, and makes when a listed pair says what it makes and how many; it posts nothing by itself.',
  },
  /**
   * AI-NEW-RECORD-1: the signed-in Builder's "New record with lines". Only
   * `proposeLinkedDocument` lists choices for it, and its answer fills in the
   * form; it is never saved from here.
   */
  linkedDocument: {
    choices: (targets: {
      linkedDocuments?: {
        readonly parent: { readonly target: string };
        readonly links: readonly { readonly target: string }[];
      };
    }) =>
      targets.linkedDocuments
        ? [
            targets.linkedDocuments.parent.target,
            ...targets.linkedDocuments.links.map((link) => link.target),
          ]
        : [],
    input: linkedDocumentInput,
    guidance: [
      'To propose a new record type with lines, draft {kind: "changeSet", selection: {kind: "linkedDocument", label, linesLabel, valueLabel, valueType, ...}} with no patches. The answer only fills in a form a person then checks, previews and saves; nothing is saved by it.',
      'Every record already has a required Name and a required link to the record type the form was opened on, and every line a line number and a required Description: do not add them again. A money column adds one Currency to the record.',
      'headerReference is one more required link on the record (the customer or supplier); reference is one required link on each line (the item). Both name a listed record type ID. columns are up to three more required line fields.',
      'stock needs reference and valueType number or exactDecimal: "take" takes the lines from stock by quantity, "valued" at moving average cost; "supply" plans incoming stock, "demand" outgoing; "demandAndTake" plans outgoing stock and takes it on confirmation, "demandAndTakeWithCost" the same at moving average cost; "receive", "receiveAgainstLines", "receiveAgainstSupply", "receiveAgainstSupplyWithCost" and "receiveWithCost" receive stock and need headerReference and exactDecimal (the three that say Against name the source record type as headerReference; "receiveWithCost" takes goods in at their own price without an order, and its headerReference is a record of the company the goods belong to, such as the paper the supplier sent).',
      'timeEntries: people clock in and out on each record. openApproval: opening a record needs an approval (supply, demand and the two demandAndTake actions only). partReturns: part of a slip can come back, with the question whether it is sent again (take, valued and the two demandAndTake actions only); set it with those actions unless the person wants whole slips only. recordCost: the cost of taken stock is recorded on each record (demandAndTakeWithCost only). enteredUnits: lines may be entered in any unit (take, valued or a receive action, exactDecimal). stockLimitLabel names an optional maximum per slip (demandAndTake actions, exactDecimal). progressLabel names a second record type that tracks partial quantities (supply or demand, exactDecimal), with optional progressBaseUnit and progressRateLabel.',
      'invoice bills the lines: it needs headerReference (the customer), a demandAndTake action and amountLabel naming one money column; its receipt records the customer payment, with another prefix. Leave out everything the person did not ask for.',
    ].join(' '),
  },
} as const;
export type ChangeSetSelectionKind = keyof typeof CHANGE_SET_SELECTIONS;
export const CHANGE_SET_SELECTION_KINDS = Object.freeze(
  Object.keys(CHANGE_SET_SELECTIONS) as ChangeSetSelectionKind[],
);
/** The selection kinds with at least one listed choice in these targets. */
export function offeredChangeSetSelections(targets: {
  customerCreditRefunds?: readonly { credit: string }[];
  heldMoneyTargets?: readonly { target: string }[];
  supplierMoney?: readonly { credit: string }[];
  supplierSettlements?: readonly { target: string }[];
  customerReceipts?: readonly { target: string }[];
  creditNotes?: readonly { target: string }[];
  recordAdditions?: readonly { entityId: string }[];
  linkedDocuments?: {
    readonly parent: { readonly target: string };
    readonly links: readonly { readonly target: string }[];
  };
}): Readonly<
  Partial<Record<ChangeSetSelectionKind, readonly [string, ...string[]]>>
> {
  const offered: Partial<
    Record<ChangeSetSelectionKind, readonly [string, ...string[]]>
  > = {};
  for (const kind of CHANGE_SET_SELECTION_KINDS) {
    const choices = CHANGE_SET_SELECTIONS[kind].choices(targets);
    if (choices.length) offered[kind] = choices as [string, ...string[]];
  }
  return offered;
}
/** The selection a change set may carry, over exactly the offered choices. */
export function changeSetSelectionSchema(
  offered: Readonly<
    Partial<Record<ChangeSetSelectionKind, readonly [string, ...string[]]>>
  >,
): z.ZodType | undefined {
  const variants = CHANGE_SET_SELECTION_KINDS.flatMap((kind) => {
    const choices = offered[kind];
    return choices ? [CHANGE_SET_SELECTIONS[kind].input(choices)] : [];
  });
  if (!variants.length) return undefined;
  return variants.length === 1
    ? variants[0]
    : z.discriminatedUnion(
        'kind',
        variants as unknown as [z.ZodObject, z.ZodObject, ...z.ZodObject[]],
      );
}
/** Description lines for the offered selections only. */
export function changeSetSelectionLines(
  offered: Readonly<Partial<Record<ChangeSetSelectionKind, unknown>>>,
): readonly string[] {
  return CHANGE_SET_SELECTION_KINDS.filter((kind) => offered[kind]).map(
    (kind) =>
      `- changeSet selection ${kind}: ${CHANGE_SET_SELECTIONS[kind].guidance}`,
  );
}

/** Coverage for the fail-closed test: every patch kind is drafted or excepted. */
export function drafterCoverage(): {
  readonly covered: readonly string[];
  readonly excepted: readonly string[];
  readonly missing: readonly string[];
  readonly unknown: readonly string[];
} {
  const covered = DRAFTER_KIND_NAMES as readonly string[];
  const excepted = Object.keys(DRAFTER_EXCEPTIONS);
  const kinds = CUSTOMIZATION_PATCH_KINDS as readonly string[];
  return {
    covered,
    excepted,
    missing: kinds.filter(
      (kind) => !covered.includes(kind) && !excepted.includes(kind),
    ),
    unknown: [...covered, ...excepted].filter((kind) => !kinds.includes(kind)),
  };
}
