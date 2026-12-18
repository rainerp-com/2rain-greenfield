import type { PoolClient } from 'pg';

/**
 * POSTING-RULES-1: the generic press's one call into the posting kernel.
 * After a company-owned record of a type an approved posting rule posts (or
 * one of its lines) has been written, in the same transaction and outside the
 * module role, `platform.posting_rule_step` (migration 0184) runs: on the
 * rule's post or reverse step it posts (the rule from that release, the
 * amounts from the stored document; the journal writer stays the only writer
 * of journal rows); on any other write it guards a posted record (an edit
 * that changes what the rule posted, an archive, or a step out of the posted
 * state other than the reverse step is refused). Any refusal rolls the write
 * back and is told to the person in a plain sentence.
 */

interface CatalogRule {
  readonly sourceTypeId?: unknown;
  readonly lines?: { readonly entityId?: unknown } | null;
  readonly post?: { readonly transitionId?: unknown };
  readonly reverse?: { readonly transitionId?: unknown } | null;
}

/** What a write to this record type is to a rule of the query catalog. */
export type PostingRuleWrite = 'post' | 'reverse' | 'edit';

/**
 * `post` or `reverse` when the write is the rule's named step; `edit` for any
 * other write to the type a rule posts or to its lines (the kernel's guard);
 * null when no rule reads the type.
 */
export function postingRuleWriteOf(
  queryCatalog: unknown,
  entityId: string,
  transitionId: string | null,
): PostingRuleWrite | null {
  const rules = (
    queryCatalog as { postingRules?: { rules?: readonly CatalogRule[] } } | null
  )?.postingRules?.rules;
  if (!Array.isArray(rules)) return null;
  const header = rules.find((rule) => rule.sourceTypeId === entityId);
  if (header && transitionId !== null) {
    if (header.post?.transitionId === transitionId) return 'post';
    if (header.reverse?.transitionId === transitionId) return 'reverse';
  }
  return header || rules.some((rule) => rule.lines?.entityId === entityId)
    ? 'edit'
    : null;
}

export class PostingRuleRefusal extends Error {
  constructor(
    readonly reason: string,
    message: string,
  ) {
    super(message);
  }
}

const roleName = (id: string) =>
  (id.split('.').at(-1) ?? id).replaceAll('_', ' ');

/** The plain sentence for a kernel refusal (never a code alone). */
export function postingRuleRefusalMessage(
  raw: string,
  write: PostingRuleWrite = 'post',
): string {
  const colon = raw.indexOf(':');
  const reason = colon < 0 ? raw : raw.slice(0, colon);
  const detail = colon < 0 ? '' : raw.slice(colon + 1).trim();
  switch (reason) {
    case 'ledger.closedBooks':
      // Owner ruling 2 (corrected): a reversal is dated as the original and
      // never moved, so changing the date is no answer for the reverse step.
      return write === 'reverse'
        ? `This record was posted on a day in a period that is closed through ${detail}. Reopen that period before reversing it.`
        : `The books are closed through ${detail}. Reopen that period or change the date before taking this step.`;
    case 'postingRule.recordPosted':
      return 'This record is posted. Take its reverse step before changing it.';
    case 'postingRule.leftPosted':
      return 'This record is posted. Only its reverse step takes it out of its posted state; take that step first.';
    case 'postingRule.recordChanged':
      return 'This record changed while the step was taken. Read it again and retry.';
    case 'ledger.staleRelease':
      return 'The application changed while this step was taken. Read the record again and retry.';
    case 'postingRule.negativeAmount':
      return `An amount this step posts is negative (${detail}). Correct it: a posting rule never moves a negative amount to the other side.`;
    case 'postingRule.roleUnmapped':
      return `The company has no account designated for ${roleName(detail)}. Designate one in the books before taking this step.`;
    case 'postingRule.forwardDate':
      return 'The date is after today: the books do not post a future date.';
    case 'postingRule.dateChanged':
      return 'This record is already posted on another date. Take its reverse step first, then post again.';
    case 'postingRule.currencyChanged':
      return 'This record is already posted in another currency. Take its reverse step first, then post again.';
    case 'postingRule.alreadyPosted':
      return 'This record is already posted with other amounts. Take its reverse step first, then post again.';
    case 'postingRule.fractionalMinorUnit':
      return `An amount (${detail}) has more decimals than its currency allows.`;
    case 'postingRule.amountMissing':
      return `An amount this step posts is empty (${detail}).`;
    case 'postingRule.dateMissing':
      return 'The accounting date is empty.';
    case 'ledger.booksNotStarted':
      return "The company's books have not started: set the books start before taking this step.";
    case 'ledger.beforeBooksStart':
      return 'The date is before the books start.';
    case 'ledger.accountInactive':
      return 'An account designated for this posting is inactive.';
    case 'ledger.previewChanged':
    case 'ledger.roleMisfit':
      return 'An account designated for this posting is not of its role. Correct the designation in the books.';
    case 'ledger.controlRoleRefused':
      return 'A posting rule may not post a customer or supplier account.';
    case 'ledger.costObjectUnavailable':
    case 'ledger.dimensionUnavailable':
      return 'A line names a cost object or dimension this company cannot post to.';
    case 'ledger.unknownCurrency':
      return 'The currency is not one the books know.';
    case 'ledger.oneEntryPerTransaction':
      return 'This step already wrote a journal entry; a posting rule cannot add a second.';
    default:
      return `The posting rule refused this step (${reason}).`;
  }
}

/** Posts the step's entry (or nothing), or guards a posted record, through the kernel. */
export async function postRuleStep(
  client: PoolClient,
  releaseId: string,
  entityId: string,
  transitionId: string | null,
  recordId: string,
  write: PostingRuleWrite = 'post',
): Promise<void> {
  try {
    await client.query('SELECT platform.posting_rule_step($1,$2,$3,$4)', [
      releaseId,
      entityId,
      transitionId,
      recordId,
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/^(postingRule|ledger)\.[A-Za-z]+/u.test(message))
      throw new PostingRuleRefusal(
        message.split(':')[0]!,
        postingRuleRefusalMessage(message, write),
      );
    throw error;
  }
}
