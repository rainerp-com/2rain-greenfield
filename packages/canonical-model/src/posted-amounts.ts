/**
 * UNIVERSAL-CALCULATIONS-2 (d): a posted or issued document's amounts are
 * never recalculated, as a PLATFORM rule. The compiler already forces every
 * header write of a posted document (document posting `freeze`) or an issued
 * open item (`draftOnly`) to be guarded; this is the runtime's own check, so
 * no stored formula on a posted document -- or on a line of one -- is ever
 * written again, whatever an owner's guard says.
 *
 * Read from the pinned operation catalog: a document posting's header is
 * posted in `state.to`; an open item is issued in every state but `draft`;
 * their lines (`lines.relation` / `lines.relationId`) follow their header.
 */
export interface PostedAmountRule {
  /** Null: the record itself; otherwise the line's link to its document. */
  readonly relationId: string | null;
  readonly stateFieldId: string;
  /** Posted in exactly this state (a document posting). */
  readonly posted?: string;
  /** Issued in every state but this one (an open item). */
  readonly draft?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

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
    const posting = op.documentPosting;
    if (isRecord(posting) && isRecord(posting.state)) {
      const field = text(posting.state.field);
      const to = text(posting.state.to);
      const header = isRecord(posting.header)
        ? text(posting.header.entity)
        : null;
      const relation = isRecord(posting.lines)
        ? text(posting.lines.relation)
        : null;
      if (field && to && header === entityId)
        add({ relationId: null, stateFieldId: field, posted: to });
      if (field && to && relation)
        add({ relationId: relation, stateFieldId: field, posted: to });
    }
    const item = op.openItem;
    if (isRecord(item) && isRecord(item.states)) {
      const field = text(item.stateFieldId);
      const draft = text(item.states.draft);
      if (!field || !draft) continue;
      if (text(item.entityId) === entityId)
        add({ relationId: null, stateFieldId: field, draft });
      const lines = isRecord(item.lines) ? item.lines : null;
      if (lines && text(lines.entityId) === entityId && text(lines.relationId))
        add({ relationId: text(lines.relationId), stateFieldId: field, draft });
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
