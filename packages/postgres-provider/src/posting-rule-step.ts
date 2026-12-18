import type { PoolClient } from 'pg';

/**
 * POSTING-RULES-1: the generic transition press's one call into the posting
 * kernel. After a company-owned record's step has written its row, in the
 * same transaction and outside the module role, a step that an approved
 * posting rule of the release names posts through
 * `platform.posting_rule_step` (migration 0184), which reads the rule from
 * that release and the amounts from the stored document; the journal writer
 * stays the only writer of journal rows. Any refusal rolls the step back and
 * is told to the person in a plain sentence.
 */

interface CatalogRule {
  readonly sourceTypeId?: unknown;
  readonly post?: { readonly transitionId?: unknown };
  readonly reverse?: { readonly transitionId?: unknown } | null;
}

/** Does a rule of this query catalog name the step? */
export function postingRuleNamesStep(
  queryCatalog: unknown,
  entityId: string,
  transitionId: string,
): boolean {
  const rules = (
    queryCatalog as { postingRules?: { rules?: readonly CatalogRule[] } } | null
  )?.postingRules?.rules;
  return (
    Array.isArray(rules) &&
    rules.some(
      (rule) =>
        rule.sourceTypeId === entityId &&
        (rule.post?.transitionId === transitionId ||
          rule.reverse?.transitionId === transitionId),
    )
  );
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
export function postingRuleRefusalMessage(raw: string): string {
  const colon = raw.indexOf(':');
  const reason = colon < 0 ? raw : raw.slice(0, colon);
  const detail = colon < 0 ? '' : raw.slice(colon + 1).trim();
  switch (reason) {
    case 'ledger.closedBooks':
      return `The books are closed through ${detail}. Reopen that period or change the date before taking this step.`;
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

/** Posts the step's entry (or nothing) through the kernel. */
export async function postRuleStep(
  client: PoolClient,
  releaseId: string,
  entityId: string,
  transitionId: string,
  recordId: string,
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
        postingRuleRefusalMessage(message),
      );
    throw error;
  }
}
