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
  return rules;
}

/** The document is posted or issued in `state`. */
export function isPostedState(rule: PostedAmountRule, state: unknown): boolean {
  if (typeof state !== 'string') return false;
  if (rule.posted !== undefined) return state === rule.posted;
  return rule.draft !== undefined && state !== rule.draft;
}
