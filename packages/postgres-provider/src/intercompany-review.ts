import type { Pool } from 'pg';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { bankStepInputs, type BoundAction } from './bank-completion-review.js';
// BATCH-247A: the generic capability constant, not the domain module's
// (press law PRESS013: generic code imports no domain module).
import { LEDGER_INTERCOMPANY_POST_CAPABILITY } from './ledger-capability-executor.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type { TaskInputReview } from './stock-setup-review.js';

/**
 * ACCOUNTING-WIRING-2: the review step of "Post intercompany step". The post
 * carries the preview code of the plan the person saw (INTERCOMPANY-2 claim
 * 2), but no screen showed that code. This step reads the preview as the
 * signed-in person (`ledger_intercompany_review`: intercompany_post in BOTH
 * companies, both live, the pinned release and the current epoch; ruling 5
 * unchanged), shows the planned lines of both companies, and binds the code
 * to the confirmation. A code the person typed that differs from the plan is
 * refused before anything can be confirmed; the ledger re-plans at the post
 * and refuses `ledger.previewChanged` if anything moved since.
 */

interface IntercompanyPreview {
  readonly previewDigest: string;
  readonly currency: string;
  readonly date: string;
  /** [company, account code, debit, credit], this company's lines first. */
  readonly rows: readonly (readonly string[])[];
}

const STEP_ARGUMENTS = [
  'counterpartyCode',
  'currency',
  'amount',
  'date',
  'fromAccountCode',
  'toAccountCode',
] as const;

const refused = (message: string): TaskInputReview => ({
  kind: 'refused',
  message,
});

/** A ledger refusal of the preview, in plain words. */
export function intercompanyRefusal(message: string): string {
  const code = /\b(ledger\.[A-Za-z]+)/u.exec(message)?.[1];
  if (code === 'ledger.unavailable')
    return 'The preview cannot be read: you need the intercompany permission in both companies, and both companies must be active.';
  if (code === 'ledger.intercompanyNotDesignated')
    return 'Set the intercompany accounts for this partner in both companies first.';
  if (code === 'ledger.intercompanyTaxAccount')
    return 'One of these accounts is the account of a sales tax, and a step between two companies has no place to say which tax. Book it by hand with a journal in each company, and name the tax and what it is for on that line.';
  return code
    ? `The step cannot be previewed (${code}). Check the partner, accounts, amount and date.`
    : 'The preview could not be read. Try again.';
}

/** The words the review shows for the planned lines of both companies. */
export function shownIntercompanyRows(
  preview: IntercompanyPreview,
  company: string,
): string {
  const side = (row: readonly string[]) =>
    row[2] ? `debit ${row[2]}` : `credit ${row[3] ?? ''}`;
  const group = (mine: boolean) =>
    preview.rows
      .filter((row) => (row[0] === company) === mine)
      .map((row) => `account ${row[1] ?? ''} ${side(row)}`)
      .join(', ');
  return `On ${preview.date} in ${preview.currency} (minor units): this company ${group(true)}; partner company ${group(false)}`;
}

export function intercompanyTaskInputReview(pool: Pool) {
  return {
    suggestions: async () => null,
    async review(
      view: RequestRuntimeView,
      action: BoundAction,
      company: string,
      inputs: Readonly<Record<string, string>>,
    ): Promise<TaskInputReview | null> {
      const inputOf = bankStepInputs(
        view,
        action,
        LEDGER_INTERCOMPANY_POST_CAPABILITY,
      );
      if (!inputOf) return null;
      const codeInput = inputOf.get('previewDigest');
      if (!codeInput)
        return refused(
          'This step cannot carry the preview code. Update the application first.',
        );
      const args: Record<string, string> = {};
      for (const argument of STEP_ARGUMENTS) {
        const input = inputOf.get(argument);
        if (input && inputs[input] !== undefined)
          args[argument] = inputs[input];
      }
      let preview: IntercompanyPreview | null;
      try {
        preview = await withTrustedRequestTransaction(
          pool,
          trustedContextForRequestRuntimeView(view),
          async (client) =>
            (
              await client.query<{ r: IntercompanyPreview | null }>(
                'SELECT platform.ledger_intercompany_review($1,$2,$3,$4,$5) AS r',
                [
                  view.release.releaseId.toLowerCase(),
                  view.pointer.fence,
                  view.entryPolicyVersion,
                  company.toLowerCase(),
                  JSON.stringify(args),
                ],
              )
            ).rows[0]?.r ?? null,
        );
      } catch (error) {
        return refused(
          intercompanyRefusal(error instanceof Error ? error.message : ''),
        );
      }
      if (!preview?.previewDigest)
        return refused('The preview could not be read. Try again.');
      const typed = (inputs[codeInput] ?? '').trim();
      if (typed !== '' && typed !== preview.previewDigest)
        return refused(
          'The preview code you typed is not the code of this plan. Leave it empty: the review shows the plan and fills it.',
        );
      return {
        kind: 'reviewed',
        inputs: { [codeInput]: preview.previewDigest },
        shown: {
          [codeInput]: shownIntercompanyRows(preview, company.toLowerCase()),
        },
      };
    },
  };
}
