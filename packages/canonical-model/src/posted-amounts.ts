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
): readonly PostedAmountRule[] {
  const rules: PostedAmountRule[] = [];
  const add = (rule: PostedAmountRule) => {
    if (
      !rules.some(
        (known) =>
          known.relationId === rule.relationId &&
          known.stateFieldId === rule.stateFieldId &&
          known.posted === rule.posted &&
          known.draft === rule.draft,
      )
    )
      rules.push(Object.freeze(rule));
  };
  for (const op of catalog) {
    if (!isRecord(op)) continue;
    if (op.documentPosting !== undefined) {
      const posting = DocumentPostingBinding.parse(op.documentPosting);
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
  // POSTED-FREEZE-1 (ruling 3): the records a posted document's FROZEN
  // stored total reads (its lines, or the records linked to it) follow the
  // document, so a write that would change that total is refused at the
  // write itself, before the refresh. A total nothing posts or bills adds
  // no rule.
  const frozen = frozenValueIds(catalog);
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
          typeof total.relationId === 'string'
        )
          for (const own of ownRules(catalog, header))
            add({ ...own, relationId: total.relationId });
    }
  }
  return rules;
}

/** A document's own posted or issued states (no line rules). */
function ownRules(
  catalog: readonly unknown[],
  entityId: string,
): readonly PostedAmountRule[] {
  const rules: PostedAmountRule[] = [];
  for (const op of catalog) {
    if (!isRecord(op)) continue;
    if (op.documentPosting !== undefined) {
      const posting = DocumentPostingBinding.parse(op.documentPosting);
      if (posting.header.entity === entityId)
        rules.push({
          relationId: null,
          stateFieldId: posting.state.field,
          posted: posting.state.to,
        });
    }
    if (op.openItem !== undefined)
      for (const item of openItemTypesOf(
        OpenItemOperationBinding.parse(op.openItem),
      ))
        if (item.entityId === entityId)
          rules.push({
            relationId: null,
            stateFieldId: item.stateFieldId,
            draft: item.states.draft,
          });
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
 * Seeds:
 * - a document posting: every field and link its roles and options name,
 *   and its cost object and dimension links;
 * - an open item: its currency, number, amounts (subtotal, total, applied,
 *   balance), counterparty link, entered amount or line amount and posting
 *   date; its tax block's date, tax point, tax total and line tax fields.
 * Closed over what computes a frozen value: a stored formula's every
 * operand (its expression, pricing inputs, totals with their filters and
 * windows: every field ID it names), and a calculation's inputs when it
 * sets a frozen value. Field and link IDs are unique across record types, so
 * one set serves every record type.
 */
export function frozenValueIds(
  catalog: readonly unknown[],
  calculations: readonly FrozenValueCalculation[] = [],
): ReadonlySet<string> {
  const frozen = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === 'string' && value.length) frozen.add(value);
  };
  const formulas: { readonly fieldId: string; readonly reads: Set<string> }[] =
    [];
  for (const op of catalog) {
    if (!isRecord(op)) continue;
    if (op.documentPosting !== undefined) {
      const posting = DocumentPostingBinding.parse(op.documentPosting);
      for (const id of Object.values(posting.roles)) add(id);
      for (const id of Object.values(posting.options)) add(id);
      if ('costObject' in posting) add(posting.costObject.relationId);
      if ('dimensions' in posting)
        for (const dimension of posting.dimensions) add(dimension.relationId);
    }
    if (op.openItem !== undefined) {
      const binding = OpenItemOperationBinding.parse(op.openItem);
      for (const item of openItemTypesOf(binding)) {
        add(item.currencyFieldId);
        add(item.numberFieldId);
        add(item.subtotalFieldId);
        add(item.totalFieldId);
        add(item.appliedFieldId);
        add(item.balanceFieldId);
        add(item.counterpartyRelationId);
        add(item.amountFieldId);
        add(item.lines?.amountFieldId);
        add(item.posting?.documentDateFieldId);
      }
      const taxes = [
        'tax' in binding ? binding.tax : undefined,
        'issue' in binding && 'tax' in binding.issue
          ? binding.issue.tax
          : undefined,
      ];
      for (const tax of taxes)
        if (tax) {
          add(tax.documentDateFieldId);
          add(tax.taxPointFieldId);
          add(tax.taxTotalFieldId);
          add(tax.lineTaxCodeFieldId);
          add(tax.lineExemptionReasonFieldId);
          add(tax.lineExemptComponentsFieldId);
        }
    }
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
