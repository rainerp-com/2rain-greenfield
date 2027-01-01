/**
 * LINK-SET-LATER slice 2 (`docs/design-notes/LINK-SET-LATER.md` §4, A2, W5):
 * the closed dependents registry and its STRUCTURAL collector.
 *
 * The collector does not look for known kinds of declaration. It walks the
 * whole normalized definition of a release and records every member whose
 * VALUE is the relation id being asked about, under the member's generalized
 * path (`customerLinks[].contactRelationId`). Each path is then looked up in
 * the closed registry below. A path the registry does not name is
 * `unclassified`, and an unclassified reference means NO set operation is
 * emitted for that link (deny by default, controls C9, C10, C20). A new
 * declaration that names a relation under a new key is therefore refused
 * until someone classifies it here, with a reason.
 *
 * Classes (note §4): `emit` -- the dependent re-reads the link when it acts,
 * or copied a value at create that is not recomputed; `confirm` -- something a
 * person already sent to a customer stops working, so a person confirms (the
 * set is always `humanRequired`; the open-link count is disclosed); `never` --
 * the link is owned by the system, a rule or a posted value, and has no set
 * operation at all (R3). S3 (Customize) emits a set operation only for
 * `emit` and `confirm`.
 */

export type LinkDependentClass = 'emit' | 'confirm' | 'never';

export interface LinkDependentRule {
  readonly class: LinkDependentClass;
  /** Why, in one line, with the code that makes it so. */
  readonly reason: string;
}

/**
 * The closed registry: generalized path -> class. Paths are relative to the
 * normalized application package (`normalizeApplicationPackage`); `[]` stands
 * for any array element. `relations[].relationId` is the declaration itself
 * and is never a dependent.
 */
export const LINK_DEPENDENT_REGISTRY: Readonly<
  Record<string, LinkDependentRule>
> = Object.freeze({
  // COPY-RECORD-1: a copy reads the link when it is made, and keeps its own.
  'recordCopies[].along[]': {
    class: 'emit',
    reason: 'a copy reads the link at the press; an earlier one keeps its own',
  },
  'recordCopies[].backLink': {
    class: 'emit',
    reason: 'filled in once, on the new record; it is a name from then on',
  },
  'recordCopies[].asksLink': {
    class: 'emit',
    reason: 'whoever presses fills it in on the new record alone',
  },
  // The set operation itself (S1 writer).
  'operations[].effect.relationId': {
    class: 'emit',
    reason:
      'the setRelationEffect of this link (S1); any other effect naming a relation is refused at compile',
  },
  // NEW-BESIDE-1: at which links a new record can be added from a form.
  'newBeside[].at[]': {
    class: 'emit',
    reason:
      'where a form offers "+ New"; it reads and writes no link of a saved record (new-beside.ts)',
  },
  // RECORD-TREE-1: a move in a tree is a change of this very link; the guard
  // asks for loops on what is stored then (record-tree-guard.ts).
  'recordTrees[].links[]': {
    class: 'emit',
    reason: 'moving the record in its tree; the writer refuses a loop',
  },
  // PARTS-BY-SECTION-1: whose cost the parts of a line are. Where a line stood
  // from which day is kept, so a change counts from its own day on (0334).
  'operations[].lineStock.host.costFor.relation': {
    class: 'emit',
    reason:
      'read from the stored line, and its earlier places are kept (line-cost-for.ts)',
  },
  'surfaces[].composition.children[].columns[].field': {
    class: 'emit',
    reason: 'a column of a table that shows the link; read on every page',
  },
  // X14 customer links: a grant re-resolves the record's contact on every use
  // (0116 contact_live_grant), and decide re-checks the record revision
  // (0127 contact_decide). A person confirms; the open-link count is shown.
  'customerLinks[].contactRelationId': {
    class: 'confirm',
    reason:
      'an open sign/view/decide link stops working once the contact differs (0116 contact_live_grant)',
  },
  // R3: posted values and system-owned links have no set operation.
  'operations[].custody.event.positionRelationId': {
    class: 'never',
    reason: 'custody events are posted against the position (custody.ts)',
  },
  'operations[].custody.holder.relationId': {
    class: 'never',
    reason:
      'custody holder is written at posting (custody-capability-executor.ts)',
  },
  'operations[].custody.kind.relationId': {
    class: 'never',
    reason:
      'custody kind is written at posting (custody-capability-executor.ts)',
  },
  'operations[].custody.lot.relationId': {
    class: 'never',
    reason: 'custody lot is written at posting',
  },
  'operations[].custody.obligor.relationId': {
    class: 'never',
    reason: 'custody obligor is written at posting',
  },
  'operations[].custody.parent.relationId': {
    class: 'never',
    reason: 'custody parent is read when a posting is made',
  },
  'operations[].custody.position.holderRelationId': {
    class: 'never',
    reason: 'custody position holder (custody.ts:229-230)',
  },
  'operations[].custody.position.kindRelationId': {
    class: 'never',
    reason: 'custody position kind (custody.ts:229-230)',
  },
  'quantityEntries[].conversion.fromRelationId': {
    class: 'never',
    reason: 'unit conversions are posted values (quantity-entry.ts:162-166)',
  },
  'quantityEntries[].conversion.toRelationId': {
    class: 'never',
    reason: 'unit conversions are posted values (quantity-entry.ts:162-166)',
  },
  'quantityEntries[].conversion.ownerRelationId': {
    class: 'never',
    reason: 'conversion owner link (quantity-entry.ts:162-166)',
  },
  'quantityEntries[].owner.relationId': {
    class: 'never',
    reason: 'the unit owner of a measured entry (quantity-entry.ts)',
  },
  'operations[].booking.links[].relationId': {
    class: 'emit',
    reason:
      'what a role of a set books is compared with the link when it is held, confirmed or moved; Cancel is always there (migration 0478)',
  },
  'operations[].booking.resourceEligibility.relationId': {
    class: 'never',
    reason:
      'a booking "related" eligibility rule names it (booking.ts:264-292)',
  },
  'openItems[].counterpartyRelationId': {
    class: 'never',
    reason:
      'an issued open item is a posted balance against its counterparty (open-item-schema.ts)',
  },
  'openItemPostings[].counterRole.recognition.creditsRelationId': {
    class: 'never',
    reason:
      'a credit note names the deferred invoice whose unrecognized revenue its next recognition run reduces (DEFERRED-REVENUE-1, open-item.ts)',
  },
  'openItemPostings[].counterRole.dimensionLinks[].lineRelationId': {
    class: 'never',
    reason:
      'an issued line is booked for the shop, department or place it names (SHOP-RESULT-1A, open-item-schema.ts)',
  },
  'openItemPostings[].counterRole.dimensionLinks[].headerRelationId': {
    class: 'never',
    reason:
      'the lines of an issued paper are booked for the shop, department or place it names (SHOP-RESULT-1A, open-item-schema.ts)',
  },
  'ledgerDimensions[].goodsLinks[]': {
    class: 'emit',
    reason:
      'read once when goods are taken and kept with the taking; a later change counts for the next one (SHOP-RESULT-2, 0330 stock_marks_fixed)',
  },
  'ledgerDimensions[].personLink': {
    class: 'emit',
    reason:
      'read at every question: who is moved to another shop reads that one from the next press on (ONE-SHOP-ROLE-1, ledger_own_result)',
  },
  'openItemPostings[].receiptComparison.orderAccountRelationId': {
    class: 'never',
    reason:
      'the original order supplier identifies the counterparty for a receipt payable (posted-charge.ts)',
  },
  'openItemPostings[].receiptComparison.arrivalAccountRelationId': {
    class: 'never',
    reason:
      'the supplier of an arrival without an order is whom its bill is owed to (BILL-FIRST-1, 0407 bill_issue_exact_review)',
  },
  'openItems[].returned.returnRelationId': {
    class: 'never',
    reason:
      'an issued credit names the return whose goods it credits (SUPPLIER-CREDIT-1, open-item-returned-goods.ts)',
  },
  'openItems[].returned.lineRelationId': {
    class: 'never',
    reason:
      'an issued credit line names the return line whose quantity it uses (SUPPLIER-CREDIT-1, open-item-returned-goods.ts)',
  },
  'openItems[].lines.relationId': {
    class: 'never',
    reason: 'the lines of a posted open item (open-item-schema.ts)',
  },
  'openItems[].credits.invoiceRelationId': {
    class: 'never',
    reason:
      'an issued credit names the invoice whose lines it takes back (CREDIT-PART-1, open-item-schema.ts)',
  },
  'openItems[].credits.lineRelationId': {
    class: 'never',
    reason:
      'an issued credit line names the invoice line whose limit it uses (CREDIT-PART-1, open-item-schema.ts)',
  },
  'openItemApplications[].sourceRelationId': {
    class: 'never',
    reason: 'a posted settlement (open-item-schema.ts)',
  },
  'openItemApplications[].targetRelationId': {
    class: 'never',
    reason: 'a posted settlement (open-item-schema.ts)',
  },
  // MOVE-IN-BOOKS-1: the place a unit leaves from. The writer asks the bookings
  // and the stock before it changes (unit_place_rests), whoever sets it.
  'operations[].documentPosting.roles.location': {
    class: 'confirm',
    reason:
      'a hand-over takes the stock of the unit from it; the writer refuses while a booking or its stock rests on the old place (stock-place-change.ts)',
  },
  'operations[].documentPosting.lines.relation': {
    class: 'never',
    reason: 'document posting reads its lines through it when it posts',
  },
  // POSTING-RULES-1/2 (classified by BATCH-249C): an owner's posting rule
  // reads its lines and its legs' dimension members when it posts; the posted
  // record's lock and freeze hold both until its reverse step.
  'postingRules[].lineRelationId': {
    class: 'never',
    reason:
      'the posting kernel reads the rule lines through it when it posts (posting-rule.ts, platform.posting_rule_step)',
  },
  'postingRules[].legs[].dimensionRelationId': {
    class: 'never',
    reason:
      'a leg posts its dimension member on the journal line; the lock and freeze hold it (posted-amounts.ts postingRuleReadIds)',
  },
  // W5, X5 document generation and gathering: the back link is written by
  // the system on the generated record. A gathering (`bill`) target is not in
  // the language yet; its keys stay unclassified until its lander adds them.
  'documentGenerations[].target.lines.backLinkRelationId': {
    class: 'never',
    reason:
      'a raised line names the line it came from (SUPPLIER-CREDIT-1, document-generation.ts)',
  },
  'documentGenerations[].target.backLinkRelationId': {
    class: 'never',
    reason: 'written by the system on the generated record (X5 generation)',
  },
  'documentGenerations[].target.lines.fromRelationId': {
    class: 'never',
    reason: 'the line structure a generation copies from (X5 generation)',
  },
  'documentGenerations[].target.lines.toRelationId': {
    class: 'never',
    reason: 'the line structure a generation writes (X5 generation)',
  },
  // OUTSIDE-1-A5: the further lists of such a button, as its first one.
  'documentGenerations[].target.moreLines[].backLinkRelationId': {
    class: 'never',
    reason: 'a raised line names the line it came from (created-lists.ts)',
  },
  'documentGenerations[].target.moreLines[].fromRelationId': {
    class: 'never',
    reason: 'the line structure a generation copies from (created-lists.ts)',
  },
  'documentGenerations[].target.moreLines[].toRelationId': {
    class: 'never',
    reason: 'the line structure a generation writes (created-lists.ts)',
  },
  // MAKE-STOCK-1: the one line a Raise makes from the record itself.
  'documentGenerations[].target.ownLine.toRelationId': {
    class: 'never',
    reason: 'the line structure a generation writes (MAKE-STOCK-1)',
  },
  'documentGenerations[].target.ownLine.map[].from': {
    class: 'emit',
    reason: 'copied once when the button is pressed; not recomputed',
  },
  'documentGenerations[].target.ownLine.map[].to': {
    class: 'emit',
    reason: 'copied once when the button is pressed; not recomputed',
  },
  'documentGenerations[].target.ownLine.unit.itemRelationId': {
    class: 'emit',
    reason: 'read once when the button is pressed; not recomputed',
  },
  // X5-DOCGEN-3: the per-line table a Raise reads, and the line table a
  // first-party module admits a Raise to write.
  'documentGenerations[].target.perLine.relationId': {
    class: 'never',
    reason: 'the line structure a per-line Raise reads (X5-DOCGEN-3a)',
  },
  'documentGenerations[].target.perLinked.relationId': {
    class: 'emit',
    reason:
      'read when the button is pressed: which records name this one now (MANY-MAKERS-1)',
  },
  // LINES-MOVE-1: the line tables whose lines go, and what is asked of a link.
  'documentGenerations[].target.linesRelationId': {
    class: 'never',
    reason: 'the line structure a move takes from and gives to (line-move.ts)',
  },
  'documentGenerations[].target.along[].relationId': {
    class: 'never',
    reason:
      'the line structure that goes along with a moved line (line-move.ts)',
  },
  'documentGenerations[].target.along[].byRelationId': {
    class: 'emit',
    reason:
      'read when the button is pressed: which lines belong to a moved one (lines-moved.ts)',
  },
  'operations[].generationTarget.lines.relation': {
    class: 'never',
    reason: 'the line table a module admits a Raise to write (X5-DOCGEN-3b)',
  },
  'queries[].generationSource.lines.relation': {
    class: 'never',
    reason: 'the line table a module admits a Raise to read (BUILTIN-LINKS-2)',
  },
  'documentGenerations[].target.header[].from': {
    class: 'emit',
    reason:
      'copied once when the button is pressed; not recomputed (disclosed, note §3.5)',
  },
  'documentGenerations[].target.header[].to': {
    class: 'emit',
    reason:
      'a value the generation wrote at create; a later change is an ordinary edit',
  },
  // BOOKING-EDGES-1: a move's condition reads the link when the move is made.
  'stateMachines[].transitions[].conditions[].relationId': {
    class: 'emit',
    reason: 'read under the record lock when the move is made (N8)',
  },
  // OUTSIDE-1-A3: the record's own link to what has to be named.
  'stateMachines[].transitions[].conditions[].throughRelationId': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A3)',
  },
  'stateMachines[].transitions[].conditions[].askedWhen.throughRelationId': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A3)',
  },
  'formulaRules[].askedWhen.throughRelationId': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A3)',
  },
  // OUTSIDE-1-A1: of which records an action asks something at all.
  'stateMachines[].transitions[].conditions[].askedWhen.left.relationIds[]': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A1)',
  },
  'stateMachines[].transitions[].conditions[].askedWhen.operand.relationId': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A1)',
  },
  'stateMachines[].transitions[].conditions[].askedWhen.operand.relationIds[]':
    {
      class: 'emit',
      reason:
        'read under the record lock when the action is made (OUTSIDE-1-A1)',
    },
  'stateMachines[].transitions[].conditions[].askedWhen.right.relationIds[]': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A1)',
  },
  'stateMachines[].transitions[].conditions[].askedWhen.relationId': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A1)',
  },
  'formulaRules[].askedWhen.left.relationIds[]': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A1)',
  },
  'formulaRules[].askedWhen.operand.relationId': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A1)',
  },
  'formulaRules[].askedWhen.operand.relationIds[]': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A1)',
  },
  'formulaRules[].askedWhen.right.relationIds[]': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A1)',
  },
  'formulaRules[].askedWhen.relationId': {
    class: 'emit',
    reason: 'read under the record lock when the action is made (OUTSIDE-1-A1)',
  },
  // APPROVAL-STEPS-1: another link is another record, so the step is asked
  // again; after the action a link that a used yes went by is held.
  'stateMachines[].transitions[].approval.inOrder.steps[].when.left.relationIds[]':
    {
      class: 'emit',
      reason:
        'read under the record lock when a step is asked, answered and used',
    },
  'stateMachines[].transitions[].approval.inOrder.steps[].when.operand.relationId':
    {
      class: 'emit',
      reason:
        'read under the record lock when a step is asked, answered and used',
    },
  'stateMachines[].transitions[].approval.inOrder.steps[].when.operand.relationIds[]':
    {
      class: 'emit',
      reason:
        'read under the record lock when a step is asked, answered and used',
    },
  'stateMachines[].transitions[].approval.inOrder.steps[].when.right.relationIds[]':
    {
      class: 'emit',
      reason:
        'read under the record lock when a step is asked, answered and used',
    },
  // HOURS-TO-BILL-1: the selling rate of clocked time is looked up through
  // these links at every press; an issued invoice keeps what it was sold at.
  'documentGenerations[].target.lines.rate.relationId': {
    class: 'emit',
    reason: 'the rate is read through the link at each press (docgen-time.ts)',
  },
  'documentGenerations[].target.lines.rate.personRelationId': {
    class: 'emit',
    reason: 'the rate row of a person is found at each press (docgen-time.ts)',
  },
  'documentGenerations[].target.lines.rate.match[].tableKey': {
    class: 'emit',
    reason: 'the rate row is matched at each press (docgen-time.ts)',
  },
  'documentGenerations[].target.lines.rate.match[].recordKey': {
    class: 'emit',
    reason: 'the rate row is matched at each press (docgen-time.ts)',
  },
  'operations[].timeClock.openWork.relationId': {
    class: 'emit',
    reason: 'open work is looked for at each Clock in (time-clock.ts)',
  },
  // GREEN-TAG-1: a step that also opens a record.
  'operations[].booking.asks.sameRelationId': {
    class: 'emit',
    reason: 'read when the exchange is confirmed; not recomputed',
  },
  'operations[].booking.asks.record.ownerRelationId': {
    class: 'emit',
    reason: 'written once with the exchange; a later change is an edit',
  },
  'operations[].booking.asks.record.backRelationId': {
    class: 'emit',
    reason: 'written once with the exchange; a later change is an edit',
  },
  'operations[].booking.asks.record.outRelationId': {
    class: 'emit',
    reason: 'written once with the exchange; a later change is an edit',
  },
  'operations[].booking.asks.record.header[].from': {
    class: 'emit',
    reason: 'copied once when the exchange is confirmed; not recomputed',
  },
  'operations[].booking.asks.record.header[].to': {
    class: 'emit',
    reason: 'a value written at create; a later change is an ordinary edit',
  },
  'operations[].opens.links[].relationId': {
    class: 'never',
    reason:
      'written by the system on the record a step opens; it says which step it came from (opened-record.ts)',
  },
  'operations[].opens.header[].from': {
    class: 'emit',
    reason: 'copied once when the step is confirmed; not recomputed',
  },
  'operations[].opens.header[].to': {
    class: 'emit',
    reason: 'a value written at create; a later change is an ordinary edit',
  },
  'operations[].opens.lines.fromRelationId': {
    class: 'never',
    reason:
      'the line structure an opened record copies from (opened-record.ts)',
  },
  'operations[].opens.lines.toRelationId': {
    class: 'never',
    reason: 'the line structure an opened record writes (opened-record.ts)',
  },
  'operations[].opens.lines.through': {
    class: 'emit',
    reason: 'followed once when the step is confirmed; not recomputed',
  },
  'operations[].opens.lines.map[].from': {
    class: 'emit',
    reason: 'copied once when the step is confirmed; not recomputed',
  },
  'operations[].opens.lines.map[].to': {
    class: 'emit',
    reason: 'a value written at create; a later change is an ordinary edit',
  },
  // Validation rules are re-read at run time against the new target (S1, P4).
  'formulaRules[].predicate.left.relationIds[]': {
    class: 'emit',
    reason: 'checked against the new target at run time (S1 linkSetBindings)',
  },
  'formulaRules[].predicate.right.relationIds[]': {
    class: 'emit',
    reason: 'checked against the new target at run time (S1 linkSetBindings)',
  },
  // FACTS-OF-DATES-1: whether the link is filled in, and the rule's words
  // beside it; asked again of the new target by the same evaluation.
  'formulaRules[].predicate.operand.relationId': {
    class: 'emit',
    reason: 'checked against the new link at run time (linkSetBindings)',
  },
  'formulaRules[].fieldAnchors[]': {
    class: 'emit',
    reason: 'where the rule speaks; nothing is stored',
  },
  'documentGenerations[].gateWhen.facts[].link': {
    class: 'emit',
    reason: 'read when the button is shown and again when it is pressed',
  },
  'logicBlocks[].uses[].inputs[].fieldId': {
    class: 'emit',
    reason:
      'a company rule reads it at the press; a calculation on saving names no link',
  },
  // Values copied at create; not recomputed (disclosed, note §3.5).
  'lineFills[].sourceLink': {
    class: 'emit',
    reason: 'line fill copies values at create; not recomputed',
  },
  'lineFills[].sourceLines': {
    class: 'emit',
    reason: 'line fill copies values at create; not recomputed',
  },
  'lineFills[].targetLines': {
    class: 'emit',
    reason: 'line fill copies values at create; not recomputed',
  },
  // SERVICE-DUE-1: what is due is worked out at each read; a link set later on
  // a reading is checked like an edited reading (meter-reading-guard.ts).
  'meterReadings[].relationId': {
    class: 'emit',
    reason: 'readings are read live; setting the link checks them again',
  },
  // SEND-MAIL-1: read when the email is prepared and again when handed over.
  'documentEmails[].customerRelationId': {
    class: 'emit',
    reason: 'the customer is read live; a change stops a waiting email',
  },
  // SMALL-GAPS-271: read when somebody looks, and never stored.
  'orderedCosts[].relationId': {
    class: 'emit',
    reason: 'what is ordered for a record is read live',
  },
  // RECORD-FOLLOWS-1: a press that sets the link is read before and after, as
  // any other press on the first record is.
  'recordFollowers[].above.relationId': {
    class: 'emit',
    reason:
      'read inside the press that sets it; what follows is told and done with it (record-follows-press.ts)',
  },
  'dueRules[].aboutRelationId': {
    class: 'emit',
    reason: 'the record it is about, and its meter, are read live',
  },
  'dueRules[].done.relationId': {
    class: 'emit',
    reason: 'the last time it was done is read live',
  },
  // ROUTES-3: what goes where is planned by filling these in later; every
  // plan is worked out from the links as they stand (place-plan-read.ts).
  'placePlans[].tripRelationId': {
    class: 'emit',
    reason: 'which trip a stop is in is read live; nothing is stored of it',
  },
  'placePlans[].carriers[].relationId': {
    class: 'emit',
    reason: 'what goes along with a trip is read live',
  },
  'placePlans[].books[].relationId': {
    class: 'emit',
    reason:
      'what is booked is compared with it whenever somebody looks, and it says so where they differ',
  },
  'placePlans[].limits[].over[]': {
    class: 'emit',
    reason: 'what a limit is over is read live, as what goes along is',
  },
  'placePlans[].limits[].amount[].path[]': {
    class: 'emit',
    reason: 'an amount behind a link of the stop is read live',
  },
  'placePlans[].limits[].counts[].path[]': {
    class: 'emit',
    reason: 'what counts behind a link of the trip is read live',
  },
  'placePlans[].limits[].most[].path[]': {
    class: 'emit',
    reason: 'the most behind a link of the trip is read live',
  },
  'progressMeasures[].sourceParentRelation': {
    class: 'emit',
    reason:
      'progress reads a line-table link; line tables are refused at emission (A9)',
  },
  'progressLinks[].lineParentRelation': {
    class: 'emit',
    reason:
      'progress reads a line-table link; line tables are refused at emission (A9)',
  },
  'progressLinks[].referenceMatch.headerRelation': {
    class: 'never',
    reason: 'the counted lines must stay on their selected parent',
  },
  'progressLinks[].referenceMatch.sourceReference': {
    class: 'never',
    reason: 'the allocated source subject must remain the same',
  },
  'progressLinks[].referenceMatch.targetReference': {
    class: 'never',
    reason: 'the counted subject must remain the same',
  },
  'progressLinks[].sourceRelation': {
    class: 'emit',
    reason:
      'progress reads a line-table link; line tables are refused at emission (A9)',
  },
  'catalogPricing.customer.eligibility.relationId': {
    class: 'emit',
    reason: 'resolved at read or copied at create; not recomputed',
  },
  'catalogPricing.rows.relationId': {
    class: 'emit',
    reason: 'resolved at read or copied at create; not recomputed',
  },
  'catalogPricing.tables.assignment.relationId': {
    class: 'emit',
    reason: 'resolved at read or copied at create; not recomputed',
  },
  'resolvedValues[].parentRelationId': {
    class: 'emit',
    reason: 'resolved at read or copied at create; not recomputed',
  },
  'resolvedValues[].tiers.rows.relationId': {
    class: 'emit',
    reason: 'resolved at read or copied at create; not recomputed',
  },
  'resolvedValues[].tiers.tables.assignment.relationId': {
    class: 'emit',
    reason: 'resolved at read or copied at create; not recomputed',
  },
  // READ-SCOPE-1: whose record it is, is asked in the SQL of every read.
  'roleReads[].ownRelationId': {
    class: 'emit',
    reason:
      'the condition reads the link at each read: a record given to somebody else leaves the one’s sight and enters the other’s',
  },
  // LOOKUP-KEEP-1: the change of the link looks the value up again, in the
  // same transaction (refillAfterLinkSet).
  'resolvedValues[].relationId': {
    class: 'emit',
    reason: 'a value nobody typed over follows the new link when it is set',
  },
  'resolvedValues[].otherwise.relationId': {
    class: 'emit',
    reason: 'a value nobody typed over follows the new link when it is set',
  },
  // PRICE-LIST-ANY-1: another customer, or another item: the price is asked
  // again in the same transaction, on the record and on its lines.
  'resolvedValues[].prices.party.relationId': {
    class: 'emit',
    reason: 'a price nobody typed over is asked again when the link is set',
  },
  // A line stays on its record; it is only the way to the customer.
  'resolvedValues[].prices.party.via[]': {
    class: 'emit',
    reason: 'the parent of a line, which no action changes',
  },
  'resolvedValues[].prices.day.via[]': {
    class: 'emit',
    reason: 'the parent of a line, which no action changes',
  },
  'resolvedValues[].prices.currency.via[]': {
    class: 'emit',
    reason: 'the parent of a line, which no action changes',
  },
  // The lists, and what a supplier asks, are read at each save.
  'resolvedValues[].prices.source.relationId': {
    class: 'emit',
    reason: 'read when a price is asked; a later change moves no saved record',
  },
  'resolvedValues[].prices.source.assignment.relationId': {
    class: 'emit',
    reason: 'read when a price is asked; a later change moves no saved record',
  },
  'resolvedValues[].prices.source.itemRelationId': {
    class: 'emit',
    reason: 'read when a price is asked; a later change moves no saved record',
  },
  'resolvedValues[].prices.source.partyRelationId': {
    class: 'emit',
    reason: 'read when a price is asked; a later change moves no saved record',
  },
  'rollups[].relationId': {
    class: 'emit',
    reason: 'totals are computed on read (ADR-0094)',
  },
  'entities[].accountLinkTarget.eligibility.relationId': {
    class: 'emit',
    reason: 'staff account link eligibility is decided when a link is made',
  },
  // Pages, lists and pickers read the column live (note §4, "Emit, no action").
  'surfaces[].calendarResourceRows.body.sources[].afterRelationId': {
    class: 'emit',
    reason:
      'what work waits for is read live each time a work plan is worked out; nothing is stored',
  },
  'surfaces[].calendarResourceRows.body.sources[].withRelationId': {
    class: 'emit',
    reason:
      'what work starts together with is read live each time a work plan is worked out; nothing is stored',
  },
  'surfaces[].calendarResourceRows.body.sources[].afterRows.rowRelationId': {
    class: 'emit',
    reason:
      'the list of what work waits for is read live each time a work plan is worked out; nothing is stored',
  },
  'surfaces[].calendarResourceRows.body.sources[].afterRows.afterRelationId': {
    class: 'emit',
    reason:
      'what a row of that list names is read live each time a work plan is worked out; nothing is stored',
  },
  'surfaces[].calendarResourceRows.body.sources[].intoRelationId': {
    class: 'emit',
    reason:
      'what work goes into is read live each time a work plan is worked out; nothing is stored',
  },
  'surfaces[].calendarResourceRows.body.sources[].also[].relationId': {
    class: 'emit',
    reason:
      'what work needs beside its first machine or person is read live each time a work plan is worked out; nothing is stored',
  },
  'surfaces[].composition.actions[].inputs[].eligibility.relationId': {
    class: 'emit',
    reason: 'picker eligibility, read live',
  },
  'surfaces[].composition.actions[].navigate.record.field': {
    class: 'emit',
    reason: 'navigation follows the link live',
  },
  'surfaces[].composition.actions[].steps[].bindings[].path[]': {
    class: 'emit',
    reason: 'action bindings read the link when pressed',
  },
  'surfaces[].composition.children[].parent.relationId': {
    class: 'emit',
    reason: 'child lists read the link live',
  },
  'surfaces[].composition.fields[].field': {
    class: 'emit',
    reason: 'the record page shows the link live',
  },
  'surfaces[].documentEditor.headerFields[].reference.create.steps[].relations[].relationId':
    {
      class: 'emit',
      reason: 'inline create of a linked record; create-time only',
    },
  'surfaces[].documentEditor.headerFields[].reference.eligibility.relationId': {
    class: 'emit',
    reason: 'picker eligibility, read live',
  },
  'surfaces[].documentEditor.headerFields[].reference.within.relationId': {
    class: 'emit',
    reason: 'picker scope, read live',
  },
  'surfaces[].documentEditor.headerRelations[].fieldId': {
    class: 'emit',
    reason: 'the editor shows the link live',
  },
  'surfaces[].documentEditor.lineFields[].defaultFrom.tiers.rows.relationId': {
    class: 'emit',
    reason: 'a default copied at create; not recomputed',
  },
  'surfaces[].documentEditor.lineFields[].defaultFrom.tiers.tables.assignment.relationId':
    {
      class: 'emit',
      reason: 'a default copied at create; not recomputed',
    },
  'surfaces[].documentEditor.lineFields[].presentation.tiers.rows.relationId': {
    class: 'emit',
    reason: 'presentation, read live',
  },
  'surfaces[].documentEditor.lineFields[].presentation.tiers.tables.assignment.relationId':
    {
      class: 'emit',
      reason: 'presentation, read live',
    },
  'surfaces[].documentEditor.lineFields[].reference.searchChildren[].relationId':
    {
      class: 'emit',
      reason: 'picker search, read live',
    },
  'surfaces[].documentEditor.lineRelations[].fieldId': {
    class: 'emit',
    reason:
      'create-only links of a line (LINE-ROWS-1); line tables are refused at emission (A9)',
  },
  'surfaces[].documentEditor.parentRelationId': {
    class: 'emit',
    reason: 'the line editor reads its header link live',
  },
  // RECORD-TREE-4: once a company arranges a page, its sections name the fields
  // and links they show; without it no part could be placed beside such a link.
  'surfaces[].layouts[].body.sections[].fields[].id': {
    class: 'emit',
    reason: 'an arranged page shows the link live',
  },
  'surfaces[].list.columns[].field': {
    class: 'emit',
    reason: 'list column, read live',
  },
  'surfaces[].list.figures.latest[].within.relation': {
    class: 'emit',
    reason: 'list figure, read live',
  },
  'surfaces[].list.figures.sums[].related.relation': {
    class: 'emit',
    reason: 'list figure, read live',
  },
  'surfaces[].list.figures.sums[].within.relation': {
    class: 'emit',
    reason: 'list figure, read live',
  },
  'surfaces[].list.progress.done.relation': {
    class: 'emit',
    reason: 'list progress, read live',
  },
  'surfaces[].list.progress.lines.relation': {
    class: 'emit',
    reason: 'list progress, read live',
  },
  'surfaces[].list.progress.supply.coverage.related.relation': {
    class: 'emit',
    reason: 'list progress, read live',
  },
  'surfaces[].list.progress.supply.coverage.relation': {
    class: 'emit',
    reason: 'list progress, read live',
  },
  'surfaces[].list.progress.supply.free.minus[].related.relation': {
    class: 'emit',
    reason: 'list progress, read live',
  },
  'surfaces[].list.views[].conditions.links[].relationId': {
    class: 'emit',
    reason: 'a saved view by a value of a linked record, read live',
  },
  'surfaces[].list.views[].conditions.where.left.relationIds[]': {
    class: 'emit',
    reason: 'a saved view by a value of a linked record, read live',
  },
  'surfaces[].list.views[].conditions.where.operand.relationId': {
    class: 'emit',
    reason: 'a saved view by a value of a linked record, read live',
  },
  'surfaces[].list.views[].conditions.where.operand.relationIds[]': {
    class: 'emit',
    reason: 'a saved view by a value of a linked record, read live',
  },
  'surfaces[].list.views[].conditions.where.right.relationIds[]': {
    class: 'emit',
    reason: 'a saved view by a value of a linked record, read live',
  },
  'surfaces[].list.views[].linked[].relation': {
    class: 'emit',
    reason: 'a saved view by a linked record, read live',
  },
  'surfaces[].list.searchChildren[].relation': {
    class: 'emit',
    reason: 'list search, read live',
  },
});

/** The declaration itself; never a dependent. */
const DECLARATION_PATH = 'relations[].relationId';
/** FACTS-OF-DATES-1: a condition reads its links the same at every depth, so
 * `all`, `any` and `not` name no path of their own. */
const NESTED_CONDITION =
  /^(formulaRules\[\]\.predicate|surfaces\[\]\.list\.views\[\]\.conditions\.where|stateMachines\[\]\.transitions\[\]\.approval\.inOrder\.steps\[\]\.when|stateMachines\[\]\.transitions\[\]\.conditions\[\]\.askedWhen|formulaRules\[\]\.askedWhen)(?:\.terms\[\]|\.term)+/u;
/** The path a use is known by. Both walks below name it here. */
const namedPath = (path: string) => path.replace(NESTED_CONDITION, '$1');

export interface LinkReference {
  readonly path: string;
  readonly class: LinkDependentClass | 'unclassified';
}

export type LinkSetDecision = LinkDependentClass | 'unclassified';

export interface LinkSetClassification {
  readonly relationId: string;
  /** never > unclassified > confirm > emit. */
  readonly decision: LinkSetDecision;
  /** Every reference found, sorted by path; one entry per path. */
  readonly references: readonly LinkReference[];
}

interface DefinitionShape {
  readonly relations?: readonly {
    readonly relationId?: unknown;
    readonly sourceEntity?: { readonly targetId?: unknown };
  }[];
  readonly customerLinks?: readonly { readonly entityId?: unknown }[];
}

/**
 * Every member of `definition` whose value is exactly `relationId`, by
 * generalized path. Keys are walked in sorted order so the result is the same
 * for the same definition, whatever its key order.
 */
export function collectLinkReferencePaths(
  definition: unknown,
  relationId: string,
): readonly string[] {
  const found = new Set<string>();
  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'string') {
      if (value === relationId && path !== DECLARATION_PATH)
        found.add(namedPath(path));
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) walk(item, `${path}[]`);
      return;
    }
    if (value !== null && typeof value === 'object')
      for (const key of Object.keys(value).sort())
        walk(
          (value as Record<string, unknown>)[key],
          path ? `${path}.${key}` : key,
        );
  };
  walk(definition, '');
  return [...found].sort();
}

export type LinkReferencePaths = (relationId: string) => readonly string[];

/**
 * `collectLinkReferencePaths` for every link of a design in one walk, for a
 * caller that asks about many. It holds for the design as it is now: a caller
 * that goes on changing the design asks again.
 */
export function linkReferencePaths(definition: unknown): LinkReferencePaths {
  const shape = definition as DefinitionShape | null;
  const found = new Map(
    (shape?.relations ?? []).map((one) => [
      String(one.relationId),
      new Set<string>(),
    ]),
  );
  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'string') {
      if (path !== DECLARATION_PATH) found.get(value)?.add(namedPath(path));
    } else if (Array.isArray(value))
      for (const item of value) walk(item, `${path}[]`);
    else if (value !== null && typeof value === 'object')
      for (const [key, item] of Object.entries(value))
        walk(item, path ? `${path}.${key}` : key);
  };
  walk(definition, '');
  return (relationId) => {
    const paths = found.get(relationId);
    return paths
      ? [...paths].sort()
      : collectLinkReferencePaths(definition, relationId);
  };
}

const RANK: Readonly<Record<LinkSetDecision, number>> = {
  emit: 0,
  confirm: 1,
  unclassified: 2,
  never: 3,
};

/**
 * Classify one link of a normalized definition. A link on a record type that
 * has a customer link is at least `confirm` (A1b): decide re-checks the
 * record revision, so ANY set on that type can stop an open link working.
 */
export function classifyLinkDependents(
  definition: unknown,
  relationId: string,
  registry: Readonly<
    Record<string, LinkDependentRule>
  > = LINK_DEPENDENT_REGISTRY,
  pathsOf: LinkReferencePaths = (id) =>
    collectLinkReferencePaths(definition, id),
): LinkSetClassification {
  const references = pathsOf(relationId).map((path): LinkReference => ({
    path,
    class: Object.hasOwn(registry, path)
      ? registry[path]!.class
      : 'unclassified',
  }));
  let decision: LinkSetDecision = 'emit';
  for (const reference of references)
    if (RANK[reference.class] > RANK[decision]) decision = reference.class;
  const shape = definition as DefinitionShape | null;
  const source = shape?.relations?.find(
    (relation) => relation.relationId === relationId,
  )?.sourceEntity?.targetId;
  if (
    decision === 'emit' &&
    typeof source === 'string' &&
    (shape?.customerLinks ?? []).some((link) => link.entityId === source)
  )
    decision = 'confirm';
  return Object.freeze({
    relationId,
    decision,
    references: Object.freeze(references),
  });
}

/** Only `emit` and `confirm` may carry a set operation (S3 consumes this). */
export function linkSetMayBeEmitted(
  classification: LinkSetClassification,
): boolean {
  return (
    classification.decision === 'emit' || classification.decision === 'confirm'
  );
}

/**
 * The confirm sentence (note §3.5, A1b), without a type name: the record page
 * (S4) names the type. Null when nothing a customer holds would stop working.
 */
export function linkSetOpenLinksSentence(count: number): string | null {
  if (!Number.isInteger(count) || count <= 0) return null;
  return count === 1
    ? '1 open customer link for this record stops working if you change this. Continue?'
    : `${String(count)} open customer links for this record stop working if you change this. Continue?`;
}
