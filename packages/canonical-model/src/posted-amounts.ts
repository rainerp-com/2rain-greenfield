/**
 * UNIVERSAL-CALCULATIONS-2 (d): a posted or issued document's amounts are
 * never recalculated, as a PLATFORM rule. The compiler already forces every
 * header write of a posted document (document posting `freeze`) or an issued
 * open item (`draftOnly`) to be guarded; this is the runtime's own check, so
 * no stored formula on a posted document -- or on a line of one -- is ever
 * written again, whatever an owner's guard says.
 *
 * Read from the pinned operation catalog, in the shapes the compiler emits
 * (each block is parsed by its own schema, so a shape drift is refused, not
 * silently skipped):
 * - a document posting (`DocumentPostingBinding`): its header is posted in
 *   `state.to`. That is every posted state: the compiler (document posting
 *   rule 5, `postedReachable`) refuses any declared transition that reaches
 *   or leaves `to`, so no later state exists;
 * - an open item (`OpenItemOperationBinding`): every item binding it names
 *   (`item` of issue / void / carry-in, `source` and `target` of apply and
 *   unapply, the legs of issue-with-apply and target issue) is issued in
 *   every state but its `draft`.
 * - POSTING-RULES-2 (batch-246 review M1, orchestrator ruling 3): an owner's
 *   posting rule of the query catalog (`postingRules.rules`, active or
 *   ended): its type is posted in its post step's to-state, from the post
 *   step until its reverse step takes it out (owner ruling 5); its line table
 *   follows. What it reads is frozen by the same derivation.
 * Their lines (`lines.relation` / `lines.relationId`) follow their header.
 */
import { DocumentPostingBinding } from './document-posting-schema.js';
import {
  OpenItemOperationBinding,
  type OpenItemTypeBinding,
} from './open-item.js';

export interface PostedAmountRule {
  /** Null: the record itself; otherwise the line's link to its document. */
  readonly relationId: string | null;
  readonly stateFieldId: string;
  /** Posted in exactly this state (a document posting's terminal state). */
  readonly posted?: string;
  /** Issued in every state but this one (an open item). */
  readonly draft?: string;
  /** POSTING-RULES-2: posted by an owner's posting rule (its reverse step unlocks). */
  readonly postingRule?: true;
  /** BATCH-249C: the posting rule's ID (the kernel's key for what it holds). */
  readonly ruleId?: string;
  /**
   * BATCH-249C (POSTING-RULES-3 M-3 ruling): the rule is ended. It holds a
   * record in its posted state only while the kernel says the rule still
   * holds an un-mirrored entry for it (`posting_rule_holds`).
   */
  readonly retired?: true;
}

/**
 * POSTING-RULES-2 (review M1): the posting rules of a release's query
 * catalog (`postingRules.rules`), as the kernel reads them. Nothing else.
 */
export function catalogPostingRules(
  queryCatalog: unknown,
): readonly Record<string, unknown>[] {
  const member = isRecord(queryCatalog) ? queryCatalog.postingRules : null;
  const rules = isRecord(member) ? member.rules : null;
  return Array.isArray(rules) ? rules.filter(isRecord) : [];
}

/**
 * POSTING-RULES-2 (review M1): every field and link ID a posting rule reads
 * (its date, currency, amounts, dimension links and line link), by the one
 * classification every posting declaration uses.
 */
export function postingRuleReadIds(rule: unknown): ReadonlySet<string> {
  return new Set(
    postingFieldReferences(rule)
      .filter((reference) => reference.class === 'frozen')
      .map((reference) => reference.id),
  );
}

/** CURRENCY-1: every field and link the posting rule in force reads that posts
 * on this step of a record type, or null where none does. */
export function readsOfPostingStep(
  queryCatalog: unknown,
  entityId: string,
  transitionId: string,
): readonly string[] | null {
  const rule = catalogPostingRules(queryCatalog).find(
    (one) =>
      one.sourceTypeId === entityId &&
      one.retired !== true &&
      isRecord(one.post) &&
      one.post.transitionId === transitionId,
  );
  return rule ? [...postingRuleReadIds(rule)] : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every item binding an open-item operation binding names. */
export function openItemTypesOf(
  binding: OpenItemOperationBinding,
): readonly OpenItemTypeBinding[] {
  if ('issue' in binding && 'apply' in binding)
    return [binding.issue.item, binding.apply.source, binding.apply.target];
  if ('item' in binding) return [binding.item];
  return [binding.source, binding.target];
}

/**
 * The rules for `entityId`: its own posted states, and for each document
 * whose lines it may be, the link and the document's posted states. A line
 * rule is offered for the document's line link; the runtime applies it only
 * when that link starts at the written entity.
 */
export function postedAmountRules(
  catalog: readonly unknown[],
  entityId: string,
  postingRules: readonly unknown[] = [],
): readonly PostedAmountRule[] {
  const rules = [...declaredRules(catalog, entityId, postingRules)];
  const add = (rule: PostedAmountRule) => {
    if (!rules.some((known) => sameRule(known, rule)))
      rules.push(Object.freeze(rule));
  };
  // POSTED-FREEZE-1 (ruling 3): the records a posted document's FROZEN
  // stored total reads (its lines, or the records linked to it) follow the
  // document, so a write that would change that total is refused at the
  // write itself, before the refresh. A total nothing posts or bills adds
  // no rule.
  const frozen = frozenValueIds(catalog, [], postingRules);
  for (const op of catalog) {
    if (!isRecord(op) || !isRecord(op.effect) || !isRecord(op.inputContract))
      continue;
    const header = isRecord(op.effect.entity) ? op.effect.entity.targetId : '';
    const derived = op.inputContract.derivedFields;
    if (typeof header !== 'string' || !Array.isArray(derived)) continue;
    for (const field of derived) {
      if (!isRecord(field) || !frozen.has(String(field.fieldId))) continue;
      for (const total of Array.isArray(field.totals) ? field.totals : [])
        if (
          isRecord(total) &&
          total.lineEntityId === entityId &&
          total.source !== 'timeEntries' &&
          total.source !== 'made' &&
          total.source !== 'booking' &&
          typeof total.relationId === 'string'
        )
          for (const own of declaredRules(catalog, header, postingRules).filter(
            (rule) => rule.relationId === null,
          ))
            add({ ...own, relationId: total.relationId });
    }
  }
  return rules;
}

const sameRule = (left: PostedAmountRule, right: PostedAmountRule) =>
  left.relationId === right.relationId &&
  left.stateFieldId === right.stateFieldId &&
  left.posted === right.posted &&
  left.draft === right.draft &&
  left.postingRule === right.postingRule &&
  left.ruleId === right.ruleId &&
  left.retired === right.retired;

/** The rules the posting and open-item declarations state themselves. */
function declaredRules(
  catalog: readonly unknown[],
  entityId: string,
  postingRules: readonly unknown[] = [],
): readonly PostedAmountRule[] {
  const rules: PostedAmountRule[] = [];
  const add = (rule: PostedAmountRule) => {
    if (!rules.some((known) => sameRule(known, rule)))
      rules.push(Object.freeze(rule));
  };
  // POSTING-RULES-2 (review M1): an owner's posting rule holds its type from
  // the post step's to-state until the reverse step; an ended one only while
  // it really holds an entry for the record (BATCH-249C, `retired`).
  for (const rule of postingRules) {
    if (!isRecord(rule) || !isRecord(rule.post)) continue;
    const posted = rule.post.toStateId;
    const stateFieldId = rule.stateFieldId;
    if (
      typeof posted !== 'string' ||
      posted === '' ||
      typeof stateFieldId !== 'string' ||
      stateFieldId === ''
    )
      continue;
    const held = {
      stateFieldId,
      posted,
      postingRule: true as const,
      ...(typeof rule.ruleId === 'string' ? { ruleId: rule.ruleId } : {}),
      ...(rule.retired === true ? { retired: true as const } : {}),
    };
    if (rule.sourceTypeId === entityId) add({ relationId: null, ...held });
    const lines = isRecord(rule.lines) ? rule.lines : null;
    if (lines?.entityId === entityId && typeof lines.relationId === 'string')
      add({ relationId: lines.relationId, ...held });
  }
  for (const op of catalog) {
    if (!isRecord(op)) continue;
    if (op.documentPosting !== undefined) {
      const posting = DocumentPostingBinding.parse(op.documentPosting);
      // A unit's stock transfer posts no document and freezes no state.
      if (!('state' in posting)) continue;
      const { field, to } = posting.state;
      if (posting.header.entity === entityId)
        add({ relationId: null, stateFieldId: field, posted: to });
      if ('lines' in posting)
        add({
          relationId: posting.lines.relation,
          stateFieldId: field,
          posted: to,
        });
    }
    if (op.openItem !== undefined)
      for (const item of openItemTypesOf(
        OpenItemOperationBinding.parse(op.openItem),
      )) {
        const draft = item.states.draft;
        if (item.entityId === entityId)
          add({ relationId: null, stateFieldId: item.stateFieldId, draft });
        if (item.lines?.entityId === entityId)
          add({
            relationId: item.lines.relationId,
            stateFieldId: item.stateFieldId,
            draft,
          });
      }
  }
  return rules;
}

/** The document is posted or issued in `state`. */
export function isPostedState(rule: PostedAmountRule, state: unknown): boolean {
  if (typeof state !== 'string') return false;
  if (rule.posted !== undefined) return state === rule.posted;
  return rule.draft !== undefined && state !== rule.draft;
}

/**
 * POSTED-FREEZE-1 (orchestrator ruling 1): what a calculation reads and
 * sets on one record type, in the shape the pinned calculation definition
 * carries (`logicBlocks[].uses[]`).
 */
export interface FrozenValueCalculation {
  readonly entityId: string;
  readonly inputs: readonly { readonly fieldId: string }[];
  readonly sets: readonly { readonly fieldId: string }[];
}

/**
 * POSTED-FREEZE-1 (rulings 1 and 2): every value a posting, an open item or
 * its tax was computed from, derived ONCE from the published declarations
 * (no list of field names, no per-type code). Once the record (or the
 * document its line belongs to) is posted or issued under
 * `postedAmountRules`, a write that changes one of these is refused on every
 * route.
 *
 * Seeds: EVERY field and link reference the posting and open-item
 * declarations and the posting rules of the query catalog make
 * (`postingFieldReferences`), walked from the parsed
 * binding itself, so a reference a later schema adds is frozen unless it is
 * classified free in `POSTING_REFERENCE_CLASS` (review R1: a line's account
 * role, its recognition dates, the stock-line flag and quantity were missed
 * by a hand-written list). The unit test fails on a schema key that is not
 * classified.
 * Closed over what computes a frozen value: a stored formula's every
 * operand (its expression, pricing inputs, totals with their filters and
 * windows: every field ID it names), and a calculation's inputs when it
 * sets a frozen value. Field and link IDs are unique across record types, so
 * one set serves every record type.
 */
export function frozenValueIds(
  catalog: readonly unknown[],
  calculations: readonly FrozenValueCalculation[] = [],
  postingRules: readonly unknown[] = [],
): ReadonlySet<string> {
  const frozen = new Set<string>();
  // POSTING-RULES-2 (review M1): what an owner's posting rule reads.
  for (const rule of postingRules)
    for (const id of postingRuleReadIds(rule)) frozen.add(id);
  const formulas: { readonly fieldId: string; readonly reads: Set<string> }[] =
    [];
  for (const op of catalog) {
    if (!isRecord(op)) continue;
    if (op.documentPosting !== undefined)
      for (const reference of postingFieldReferences(
        DocumentPostingBinding.parse(op.documentPosting),
      ))
        if (reference.class === 'frozen') frozen.add(reference.id);
    if ('openItem' in op && op.openItem !== undefined)
      for (const reference of postingFieldReferences(
        OpenItemOperationBinding.parse(op.openItem),
      ))
        if (reference.class === 'frozen') frozen.add(reference.id);
    const contract = isRecord(op.inputContract) ? op.inputContract : null;
    if (contract && Array.isArray(contract.derivedFields))
      for (const field of contract.derivedFields)
        if (isRecord(field) && typeof field.fieldId === 'string') {
          const reads = new Set<string>();
          namedFieldIds(field, reads, true);
          formulas.push({ fieldId: field.fieldId, reads });
        }
  }
  const closures: [readonly string[], readonly string[]][] = [
    ...formulas.map((formula): [string[], string[]] => [
      [formula.fieldId],
      [...formula.reads],
    ]),
    ...calculations.map((use): [string[], string[]] => [
      use.sets.map((set) => set.fieldId),
      use.inputs.map((input) => input.fieldId),
    ]),
  ];
  let grew = true;
  while (grew) {
    grew = false;
    for (const [targets, reads] of closures)
      if (targets.some((id) => frozen.has(id)))
        for (const id of reads)
          if (!frozen.has(id)) {
            frozen.add(id);
            grew = true;
          }
  }
  return frozen;
}

/**
 * Every field and link ID a compiled formula names: `fieldId`, any key
 * ending in `FieldId`, `relationId` and `relationIds` (a value read through
 * a header link is that header's value). The top-level `fieldId` is the
 * formula's own target, not an operand.
 */
function namedFieldIds(value: unknown, out: Set<string>, top = false): void {
  if (Array.isArray(value)) {
    for (const entry of value) namedFieldIds(entry, out);
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, entry] of Object.entries(value)) {
    if (top && key === 'fieldId') continue;
    if (
      typeof entry === 'string' &&
      (key === 'fieldId' || key.endsWith('FieldId') || key === 'relationId')
    )
      out.add(entry);
    else if (key === 'relationIds' && Array.isArray(entry)) {
      for (const id of entry) if (typeof id === 'string') out.add(id);
    } else namedFieldIds(entry, out);
  }
}

/**
 * POSTED-FREEZE-1 fix (review R1, orchestrator ruling 1): how each key of a
 * posting or open-item declaration that holds an ID is treated. `frozen`: a
 * field or link of the document or its lines that the issue, the posting or
 * the recognition schedule reads. `free`: a field reference the core alone
 * moves, or one nothing posts (named, so leaving it editable is a decision).
 * `structural`: not a record field at all (a record type, an operation, a
 * state, a ledger role, a number sequence, a rule's own ID). A key missing
 * here is treated as frozen at runtime and fails the unit test.
 * `roles` and `options` are maps: each of their values takes the map's class.
 */
export const POSTING_REFERENCE_CLASS: Readonly<
  Record<string, 'frozen' | 'free' | 'structural'>
> = Object.freeze({
  // Open item: the document's figures, number, currency and counterparty.
  currencyFieldId: 'frozen',
  numberFieldId: 'frozen',
  subtotalFieldId: 'frozen',
  totalFieldId: 'frozen',
  appliedFieldId: 'frozen',
  balanceFieldId: 'frozen',
  counterpartyRelationId: 'frozen',
  amountFieldId: 'frozen',
  relationId: 'frozen',
  documentDateFieldId: 'frozen',
  // Its posting rule's line reads (0083, 0102, 0155, 0198).
  lineRoleFieldId: 'frozen',
  lineAccountFieldId: 'frozen',
  stockLineFieldId: 'frozen',
  itemFieldId: 'frozen',
  quantityFieldId: 'frozen',
  receiptLink: 'frozen',
  costObjectLink: 'frozen',
  // SHOP-RESULT-1A: what gives a line its shop, department or place; the
  // line's own link is `lineRelationId` below. `otherwise` is a journal's.
  headerRelationId: 'frozen',
  otherwise: 'frozen',
  startFieldId: 'frozen',
  endFieldId: 'frozen',
  periodsFieldId: 'frozen',
  creditsRelationId: 'frozen',
  // CREDIT-PART-1: the invoice a credit names, and the lines it takes back.
  // SUPPLIER-CREDIT-1: the return a credit names, its lines and theirs.
  invoiceRelationId: 'frozen',
  returnRelationId: 'frozen',
  lineRelationId: 'frozen',
  lineParentRelationId: 'frozen',
  originalLineRelationId: 'frozen',
  lineEntityId: 'structural',
  // SUPPLIER-CREDIT-1: the action that sent the credited goods back.
  operationId: 'structural',
  live: 'structural',
  // Its tax block.
  taxPointFieldId: 'frozen',
  taxTotalFieldId: 'frozen',
  lineTaxCodeFieldId: 'frozen',
  lineExemptionReasonFieldId: 'frozen',
  // SALES-TAX-T4A: what the tax rules are asked with, and a person's reason.
  // The place of a billed record (`sources[].fieldId`) is frozen by `fieldId`
  // below where its own type is posted, as its other money facts are.
  lineKindFieldId: 'frozen',
  lineReasonFieldId: 'frozen',
  placeFieldId: 'frozen',
  lineNumberFieldId: 'frozen',
  lineExemptComponentsFieldId: 'frozen',
  // SALES-TAX-T7A: the tax a bill prints; a journal line's tax and its use,
  // whose two choices are options and not fields.
  printedTaxFieldId: 'frozen',
  taxFieldId: 'frozen',
  useFieldId: 'frozen',
  claimedBackOptionId: 'structural',
  paymentOptionId: 'structural',
  // Application ends (no posted rule of their own; frozen for completeness).
  sourceRelationId: 'frozen',
  targetRelationId: 'frozen',
  // Document posting: its roles, options, line link, cost and dimensions.
  roles: 'frozen',
  options: 'frozen',
  relation: 'frozen',
  // UNIT-STOCK-1: a stock transfer's `roles`, named one by one by its schema.
  // They take the map's class, as above; the bookable unit that holds them is
  // never posted itself (`declaredRules`), so no edit of it is refused.
  item: 'frozen',
  location: 'frozen',
  outLocation: 'frozen',
  trackingNumber: 'frozen',
  // RETURN-PART-1: what a part return's line puts back, and how much.
  originalLine: 'frozen',
  quantity: 'frozen',
  // RETURN-PART-2: where that line put the goods.
  place: 'frozen',
  // MAKE-STOCK-1: for how many the cost of a finish was. The record's own
  // `item` and `quantity` are read too; that record is never posted itself.
  usedFor: 'frozen',
  // Moved only by the cores (issue, settle, void, post), never a figure.
  stateFieldId: 'free',
  field: 'free',
  // Carry-in only: a due date and the old system's gross, never posted.
  dueDateFieldId: 'free',
  legacyGrossFieldId: 'free',
  // CUSTOMER-TERMS-1: read when it is issued, stored then as its due date.
  daysFieldId: 'free',
  endOfNextMonthFieldId: 'free',
  // What the owner calls the record asked: words, no field.
  name: 'structural',
  // Not record fields.
  entityId: 'structural',
  entity: 'structural',
  engine: 'structural',
  // MAKE-STOCK-1: the action whose right a finish asks beside its own.
  addCost: 'structural',
  // MADE-COST-1: which cost line of a finish it is, its words, and the lines a
  // percentage is of. A number of the record that is one is `fieldId`.
  line: 'structural',
  label: 'structural',
  of: 'structural',
  // UNIT-STOCK-1: the booking slot and its two hand-over operations.
  slotId: 'structural',
  out: 'structural',
  back: 'structural',
  id: 'structural',
  from: 'structural',
  to: 'structural',
  draft: 'structural',
  open: 'structural',
  partiallySettled: 'structural',
  settled: 'structural',
  void: 'structural',
  sequenceId: 'structural',
  defaultRoleId: 'structural',
  holdingRoleId: 'structural',
  allowedRoleIds: 'structural',
  issueOperation: 'structural',
  receiveOperation: 'structural',
  sendBackOperation: 'structural',
  applyOperationId: 'structural',
  receiptIssue: 'structural',
  receiptRead: 'structural',
  invoiceRead: 'structural',
  // POSTING-RULES-2 (review M1): an owner's posting rule of the query
  // catalog. Its date, currency, amounts (`fieldId`), dimension links and
  // line link (`relationId`) are frozen; its own ID, type, steps, states,
  // legs, roles and dimension kinds are not record fields.
  dateFieldId: 'frozen',
  fieldId: 'frozen',
  ruleId: 'structural',
  sourceTypeId: 'structural',
  transitionId: 'structural',
  fromStateId: 'structural',
  toStateId: 'structural',
  legId: 'structural',
  roleId: 'structural',
  dimensionId: 'structural',
});

const DECLARED_ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const MAP_KEYS = new Set(['roles', 'options']);

/**
 * Every ID a parsed posting or open-item binding holds, with the class of
 * the key that holds it (an unclassified key counts as frozen).
 */
export function postingFieldReferences(binding: unknown): readonly {
  readonly key: string;
  readonly id: string;
  readonly class: 'frozen' | 'free' | 'structural';
}[] {
  const out: {
    key: string;
    id: string;
    class: 'frozen' | 'free' | 'structural';
  }[] = [];
  const visit = (value: unknown, key: string, inMap: boolean): void => {
    if (typeof value === 'string') {
      if (DECLARED_ID.test(value))
        out.push({
          key,
          id: value,
          class: POSTING_REFERENCE_CLASS[key] ?? 'frozen',
        });
      return;
    }
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry, key, false);
      return;
    }
    if (!isRecord(value)) return;
    for (const [name, entry] of Object.entries(value))
      visit(entry, inMap ? key : name, !inMap && MAP_KEYS.has(name));
  };
  visit(binding, '', false);
  return out;
}
