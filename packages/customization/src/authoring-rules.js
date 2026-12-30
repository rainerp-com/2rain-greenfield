import { DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY, } from './apply.js';
import { CHANGE_KINDS, authoringRuleEntries, boardView, bookingSet, calendarView, inRegistryOrder, resourceRowsView, timelineView, } from './change-kinds/index.js';
/**
 * The platform's own authoring rules, stated to the AI drafter so a
 * well-formed draft is not refused for a rule it was never told
 * (AI-BUILD-1 slice 2, item 2). Each entry restates the refusals patch
 * application produces under that code (`apply.ts`); the `Record` type makes
 * a new refusal code a compile error until its rule is written here. The
 * compiler rules below restate compiler diagnostics a well-formed draft can
 * still meet.
 */
export const AUTHORING_RULES = Object.freeze({
    CUSTOMIZE_POSTING_CONFLICT: [
        'An action that leads into the stage of a posting step without being that step is refused, whichever of the two is added last: the record would stand there and nothing would be in the books. Give it another stage.',
        'Only one posting can issue a listed document type. Use roles offered for that type, with only the default unless each line chooses among at least two roles.',
    ],
    CUSTOMIZE_DUPLICATE_LABEL: [
        'Within one lifecycle every state label is distinct and every action (transition) label is distinct: when several states move to the same state, give each move its own action label (for example "Mark lost from lead" and "Mark lost from proposal"), never one label on several transitions.',
        'Field labels are distinct within one record type and within one line table; a new field must not reuse an existing field label of that record type.',
        'A record type has at most one link with a given label; a list has at most one saved view with a given name; Today has at most one metric card with a given name; a choice field cannot gain an option it already offers.',
    ],
    CUSTOMIZE_BOOKING_RULE_CONFLICT: [
        'Select one offered binding, its fields and choice values. Retire the active tenant rule before declaring a replacement. Related eligibility is advisory. When required work values are all blank, no candidate is eligible.',
    ],
    CUSTOMIZE_BOOKING_CLASS_CONFLICT: [
        'Bind each class once. The class and reservation owner need their released update permission and detail query. Members need a detail query.',
    ],
    CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT: [
        'Declare a record type bookable by named record once, with its offered detail query and read permission. A type booked by class cannot also be booked by named record. Declaring a resource on its own changes nothing in the published app; it becomes bookable when the first role that books it is published.',
    ],
    CUSTOMIZE_BOOKING_SLOT_CONFLICT: [
        'A role is declared after its resource is declared bookable (earlier in the change set or already published). The owner is a company-owned record type with an offered detail query and update permission, and is not the resource itself. A role name is used once per owner and is permanent.',
    ],
    CUSTOMIZE_BOOKING_STATES_CONFLICT: [
        'Limit a listed booking role to listed states of its owner record. A role has at most one active rule; open the old rule in the same change before setting a new one. Cancel is always allowed. Remove or re-place a placed Hold or Confirm button first.',
    ],
    CUSTOMIZE_RECORD_TYPE_EXISTS: [
        'A new record type label must differ from every existing record type label.',
    ],
    CUSTOMIZE_REUSE_CHOICE_NEEDED: [
        'When a record type this change set adds already exists (the same label), add a reuse entry for it: use the existing record type (each incompatible field, link, line table or rule then needs map, add as new, or leave out) or keep both under a different label. A mapped field must have the same kind, unit, currency, scale, choices, required and unique settings.',
        'A rule the existing record type does not have (an approval on or off, a lifecycle, a linked step, posting) changes it for everyone using it: the owner answers add (apply it) or leave out. A member the sharing check does not compare (a list view, layout, choice, stock or fill binding) can only be left out. Name each part exactly as the question names it.',
    ],
    CUSTOMIZE_TARGET_NOT_FOUND: [
        'Every ID you use is listed below or is the predictable ID of a record type created earlier in the same change set; never invent other IDs.',
        'A link is created in the same change set as the record type it starts from, or added later to a record type or line table that already exists (then it must be optional, and records saved before it keep it empty and cannot be given it yet); both record types must exist.',
        'A customer approve/decline link locks its record once decided: the record can be changed only in its first state, so neither move may return it to that state.',
    ],
    CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET: [
        'Only the record types listed as targets can be customized. Line tables cannot have Address fields.',
    ],
    CUSTOMIZE_TARGET_NOT_CHOICE: ['addChoice targets a choice field only.'],
    CUSTOMIZE_CHOICE_PLATFORM_OWNED: [
        'Only choice fields added by customization can gain choices; the listed choice fields are the ones that can.',
    ],
    CUSTOMIZE_LIST_VIEW_INVALID: [
        'A list has at most eight saved views. A saved view sorts only by sortable columns it shows and pins at most one value per filter field, up to three: a declared filter value, a choice or status option of the record type, or "mine" through a link to the workers (one per view; it narrows the list and is not a permission). Hiding columns must keep the columns a saved view uses, including a worker link a view reads as mine. A charge so far needs a price rule that drafts onto an invoice for the list\'s record type.',
    ],
    CUSTOMIZE_FIELD_NOT_ON_LIST: [
        'A list keeps at least one visible column and its record title; arrange only the columns listed for that list.',
    ],
    CUSTOMIZE_RECORD_TEMPLATE_CONFLICT: [
        'A record template selects a listed collection, its declared context and compatible fields, including every required column.',
    ],
    // CHANGE-KIND-SCAFFOLD-1: derived from each kind's descriptor.
    ...authoringRuleEntries(inRegistryOrder(CHANGE_KINDS, [
        resourceRowsView,
        bookingSet,
        timelineView,
        calendarView,
        boardView,
    ])),
    CUSTOMIZE_MAP_CONFLICT: [
        'A map view names a listed map collection, one of its direct Address fields and one of its listed route-order fields; a route group, day field or saved view must be one listed for that collection. Editing or retiring a map view requires its current revision.',
    ],
    CUSTOMIZE_REPORT_CONFLICT: [
        'Use the field IDs and measures offered for the selected report source. Edit or retire only a listed active report, on its original source.',
    ],
    CUSTOMIZE_PRESENTATION_CONFLICT: [
        'A colour rule compares values the list already shows, of the same type, and picks success, attention, blocked, inProgress or neutral with a word. Column sizes are narrow, normal, wide or auto. Editing or retiring needs the current revision.',
    ],
    CUSTOMIZE_POPUP_CONFLICT: [
        'Bind a button to an offered Task using its listed inputs. Editing or retiring a button requires its current revision.',
    ],
    CUSTOMIZE_OPEN_ITEM_CONFLICT: [
        'declareOpenItem names a company-owned record type you built, after its lifecycle (draft, open, partially settled, settled, void with an issue action from draft to open), its required counterparty link and its fields: either a line table (lines) or an entered amount (amountField), never both. A record type is declared once: its direction, side and number series are fixed, and its number field must not already be numbered.',
        'declareOpenItemApplication comes after both items are declared: its source is a required link to a credit-side item, its target a required link to a debit-side item of the same direction (a payable never settles a receivable), and it has no other required link.',
    ],
    CUSTOMIZE_SIGNATURE_CONFLICT: [
        'amendSignatureConsent names an active listed signature slot; fromRevision is its current consent revision and revision is higher by 1 to 1,000, with words that differ from the current ones. retireSignatureSlot names a listed active slot and lists only the contact links that ask for it.',
    ],
    CUSTOMIZE_LAYOUT_CONFLICT: [
        'A layout edit uses the listed section and field IDs of that layout.',
    ],
    CUSTOMIZE_BILLING_BINDING_INVALID: [
        "bindRatePlan binds a rate plan version you added to a company-owned record type you built, once per plan. A record type already billed takes another binding only under a new binding name, for other work than its bindings bill (never a second time charge: put both rates in one plan; never the same meter twice; never a fixed fee under a component ID already billed), with the same customer, currency and invoice type; its one Generate charges drafts every binding onto one invoice. Each binding names a required customer link (to the invoice's customer type when it drafts), a currency field, a start and an end date-time, and, to generate charges, a receivable invoice type with lines whose only required fields Generate fills. To bill booking possession (hand-over to return) choose a tracked booking slot the record type owns, in the plan's unit, and no quantity field. Never supply ids.",
    ],
    CUSTOMIZE_LINE_STOCK_INVALID: [
        'declareLineStock makes the lines of a company-owned record type you built take stock: a lines table, a required line link to an Item, a number field for the quantity, and a link to a Location on the lines or on the record. This version takes stock with a button and counts quantity only. Never supply ids.',
    ],
    CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED: [
        "A calculation use binds each input to a field it can read (a whole number to a number or money field with at least the field's decimal places, text to text, choice or date, a date to a date, yes or no to yes or no) and each set output to a field it fits. It never sets a field the platform writes: the state, an assigned number, a calculated, resolved or quantity-entry value, or a field no create or edit action writes; a field only a create writes can only be a default (whenEmpty). It may set a field a formula reads (the platform recalculates the formula after it), but not a field a price or value lookup reads, and no calculation may read a value the platform calculates from a field a calculation on that record type sets. On a record type whose edits go through approved changes, it sets only fields the amendment writes. An input may be optional (null when the field is empty) only with an example where it is null.",
    ],
    CUSTOMIZE_LINE_FILL_INVALID: [
        "declareLineFill lets a company-owned record type you built fill its lines from the lines of the record one of its links names: the record type, its lines table, the link, that record type's lines table, a number field on the record for how many to make, optionally a number field on the source for how many it makes, the line fields or links to copy (scaled: true multiplies a number), and the lifecycle states where the button is offered. One fill per link. Never supply ids.",
    ],
    CUSTOMIZE_STRUCTURE_INVALID: [
        'declareStructure lets the lines of a company-owned record type you built name another record of the same type: a lines table, an optional link on the lines to that same record type (add it with addLink first), and a number field on the lines for the quantity; batch, item, makes, isDefault and explode are optional. Leave rollUp out for now.',
    ],
    CUSTOMIZE_ITEM_FLOW_INVALID: [
        'declareItemFlow makes the lines of a company-owned record type you built count toward stock planning, as demand (Committed) or supply (On order) on Stock by item and the Buying worklist: a lines table, a line link to an Item, a number field for the quantity, optionally a number field for what is already done, and the states of the record in which its lines count -- never its first state and never one it cannot leave. One flow per lines table and direction, at most four.',
    ],
    CUSTOMIZE_TIME_CLOCK_INVALID: [
        'addTimeEntries puts Clock in and Clock out on one company-owned record type you built, once per record type, with two more actions on its page. setTimeClockRules sets the time rules for the whole business; a new one replaces the one before. Never supply ids.',
    ],
    CUSTOMIZE_WORK_LOG_INVALID: [
        'addWorkLog puts a work log on one company-owned record type you built, once per record type: an Add log entry action and a Work log section where each entry records who wrote it and when, and is never edited or deleted. Say whether entries have a kind (such as Found, Did, Next; required or optional) and who may add entries. Never supply ids.',
    ],
    CUSTOMIZE_GUARD_MOVE_INVALID: [
        'guardMove makes an action of a record type wait for the record it links to: choose a listed action, a listed link and stages of the linked record type. Every action into the same stage waits too. Or it makes the action wait for a listed signature slot of the record type itself, signed on a document made from the record as it is now; the action must lead to a stage where the record can no longer be edited. Or it asks for listed facts of the record (then, and when unless always), as addValidation whenThen does. It needs its own draft. Never supply ids.',
    ],
    CUSTOMIZE_OPENED_STAGES_CONFLICT: [
        'A record type whose further stages were opened for editing (extendLifecycle with editableIn) takes no approval, posting, open item, customer signature or customer decision, and the other way round: what was settled is never edited afterwards. The owner takes one of the two away first.',
    ],
    CUSTOMIZE_DOCUMENT_GENERATION_INVALID: [
        'declareDocumentGeneration puts a button on one company-owned record type you built that creates one record of another (target kind create): a link on the new record type back to the first one, header and line values copied field to field of the same kind (never into a calculated, numbered or state field), every required field and link of the new record filled. A credit note for billed goods that came back (target kind credit) is not drafted as a member; it is the returnCredit box of recordAdditions, where that is offered. Billing lines onto an invoice (target kind bill) is not available yet. Never supply ids.',
    ],
});
/**
 * Patch application's typed `unsupported` outcomes that a well-formed draft
 * can meet, and the compiler diagnostics (`packages/compiler`). The ones in
 * DRAFT_SHAPE_CAPABILITIES are mistakes in the draft's shape and are repaired;
 * the rest are platform limits and come back to the person as they are.
 */
export const COMPILER_AUTHORING_RULES = Object.freeze([
    "A record type's first field is its name and is a text field.",
    'A lifecycle declares 2 to 12 states and 1 to 24 transitions. Its initial state is one of its states; every action goes from a declared state to a different declared state.',
    'Lifecycles and line tables go only on tenant record types (ones created by customization); a line table may have its own lifecycle. A record type can have several distinctly named line tables. Its single lifecycle grows through extendLifecycle.',
    'A link from a line table is added in the change set that creates the line table; a line carries at most four links, and its date-time fields are added with addDateTimeField on the line record type.',
    'A line table includes a text field that names a row.',
    'A link to the same record type must be optional. A record type holds any number of links; a list shows its first 16 columns, a record page its first 48 entries and four related records by default; the rest stay stored and are reached through Arrange and the form.',
    'An Address field goes on a record type with a record page; a map placement names an Address field and an existing section of that record page.',
    'arrangeLayout with upFront names added fields of one listed form; order, hide and relabel arrange list columns only. Today has at most eight metric cards.',
    'declareDocumentTax names a listed taxable document type; a credit-side one sets taxPoint true, since a credit reverses at the rate of the original document; one that takes back lines of an invoice or goods of a supplier bill is declared in one changeSet with that document and sets no taxPoint; printedTax only on a supplier bill, with a limit the person said.',
]);
/** `unsupported` capabilities from patch application that are draft mistakes. */
export const DRAFT_SHAPE_CAPABILITIES = Object.freeze([
    'invalid lifecycle state',
    'line tables without a text field',
    'required links to the same record type',
    'arrangeLayout.upFront',
    'arrangeLayout.recordPage',
    DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY,
]);
export function authoringRuleLines() {
    return [
        ...new Set([
            ...Object.values(AUTHORING_RULES).flat(),
            ...COMPILER_AUTHORING_RULES,
        ]),
    ];
}
