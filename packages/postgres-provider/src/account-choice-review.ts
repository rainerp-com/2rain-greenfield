import type { Pool, PoolClient } from 'pg';
import { LEDGER_MAP_PUT_CAPABILITY } from '../../canonical-model/src/open-item.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { bankStepInputs, type BoundAction } from './bank-completion-review.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type { TaskInputReview } from './stock-setup-review.js';

/**
 * ACCOUNT-MAP-1: the review step of "Choose account". The person names a use
 * in words ("Cash") and one of the company's active accounts of that kind.
 * The review shows the account by code and name with the one it replaces, and
 * the confirmation binds a token: the account's id with the code, name and
 * map version the review showed. The executor reads the same facts again in
 * the write transaction and refuses a token that no longer matches them, so
 * what was shown is what is stored. No tax role and no currency or tax
 * qualifier can be chosen here.
 */

export interface ChoiceAccount {
  readonly accountId: string;
  readonly roleId: string;
  readonly code: string;
  readonly name: string;
  /** This account is the role's current choice. */
  readonly chosen: boolean;
}

export interface AccountChoices {
  /** The map version, or null when the books have no map yet. */
  readonly version: string | null;
  readonly accounts: readonly ChoiceAccount[];
}

export interface ConfirmedChoice {
  readonly accountId: string;
  readonly code: string;
  readonly name: string;
  readonly version: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const VERSION = /^(0|[1-9][0-9]{0,17})$/u;

/** A core role in words: `…:role.accrued_liability` is "Accrued liability". */
export function roleWords(roleId: string): string {
  const words = roleId.slice(roleId.lastIndexOf('.') + 1).replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const confirmedChoiceToken = (choice: ConfirmedChoice): string =>
  JSON.stringify({
    accountId: choice.accountId,
    code: choice.code,
    name: choice.name,
    version: choice.version,
  });

/** A confirmed token, exactly as the review made it, or null. */
export function parseConfirmedChoice(token: unknown): ConfirmedChoice | null {
  if (typeof token !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(token);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    return null;
  const { accountId, code, name, version, ...rest } = parsed as Record<
    string,
    unknown
  >;
  return Object.keys(rest).length === 0 &&
    typeof accountId === 'string' &&
    UUID.test(accountId) &&
    typeof code === 'string' &&
    typeof name === 'string' &&
    typeof version === 'string' &&
    VERSION.test(version)
    ? { accountId, code, name, version }
    : null;
}

/** The company's choices, as the signed-in person may read them. */
export async function readAccountChoices(
  client: PoolClient,
  releaseId: string,
  fence: string | number,
  company: string,
): Promise<AccountChoices> {
  const { rows } = await client.query<{ r: AccountChoices }>(
    'SELECT platform.ledger_account_choice_read($1,$2,$3) AS r',
    [releaseId, fence, company],
  );
  return rows[0]!.r;
}

/** Why a confirmed choice no longer holds, or null when it does. */
export function choiceRefusal(
  choices: AccountChoices,
  roleId: unknown,
  confirmed: ConfirmedChoice,
): string | null {
  const account = choices.accounts.find(
    (a) => a.accountId === confirmed.accountId && a.roleId === roleId,
  );
  if (!account) return 'ledger.accountUnavailable';
  return account.code === confirmed.code &&
    account.name === confirmed.name &&
    choices.version === confirmed.version
    ? null
    : 'ledger.priorChanged';
}

const refused = (message: string): TaskInputReview => ({
  kind: 'refused',
  message,
});

const suggestedAccount = (a: ChoiceAccount) =>
  `${a.code} · ${a.name} · ${roleWords(a.roleId)}${a.chosen ? ' (current choice)' : ''}`;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The typed use and account resolved to one choice, or a plain refusal. */
export function resolveAccountChoice(
  choices: AccountChoices,
  use: string,
  typed: string,
):
  | {
      readonly roleId: string;
      readonly token: string;
      readonly shownUse: string;
      readonly shownAccount: string;
    }
  | { readonly refusal: string } {
  if (choices.version === null)
    return { refusal: 'Set the books start for this company first.' };
  const uses = [...new Set(choices.accounts.map((a) => a.roleId))];
  const roleId = uses.find((r) => same(roleWords(r), use));
  if (!roleId)
    return {
      refusal: uses.length
        ? `Choose one of these uses: ${uses.map(roleWords).join(', ')}.`
        : 'This company has no active account to choose. Set up its chart first.',
    };
  const words = roleWords(roleId);
  const accounts = choices.accounts.filter((a) => a.roleId === roleId);
  const account =
    accounts.find((a) => a.code === typed) ??
    accounts.find((a) => same(suggestedAccount(a), typed));
  if (!account)
    return {
      refusal: `Choose one of these active ${words} accounts: ${accounts.map((a) => `${a.code} ${a.name}`).join(', ')}.`,
    };
  if (account.chosen)
    return {
      refusal: `${account.code} ${account.name} is already the account ${words} uses.`,
    };
  const now = accounts.find((a) => a.chosen);
  return {
    roleId,
    token: confirmedChoiceToken({
      accountId: account.accountId,
      code: account.code,
      name: account.name,
      version: choices.version,
    }),
    shownUse: `${words} (now: ${now ? `${now.code} · ${now.name}` : 'no account chosen'})`,
    shownAccount: `${account.code} · ${account.name}`,
  };
}

export function accountChoiceTaskInputReview(pool: Pool) {
  const read = (view: RequestRuntimeView, company: string) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        readAccountChoices(
          client,
          view.release.releaseId.toLowerCase(),
          view.pointer.fence,
          company.toLowerCase(),
        ),
    );
  const inputsOf = (view: RequestRuntimeView, action: BoundAction) => {
    const inputOf = bankStepInputs(view, action, LEDGER_MAP_PUT_CAPABILITY);
    const role = inputOf?.get('roleId');
    const account = inputOf?.get('accountId');
    return role && account ? { role, account } : null;
  };
  return {
    async suggestions(
      view: RequestRuntimeView,
      action: BoundAction,
      company: string,
    ): Promise<Readonly<Record<string, readonly string[]>> | null> {
      const input = inputsOf(view, action);
      if (!input) return null;
      const { accounts } = await read(view, company);
      return {
        [input.role]: [...new Set(accounts.map((a) => roleWords(a.roleId)))],
        [input.account]: accounts.map(suggestedAccount),
      };
    },
    async review(
      view: RequestRuntimeView,
      action: BoundAction,
      company: string,
      inputs: Readonly<Record<string, string>>,
    ): Promise<TaskInputReview | null> {
      const input = inputsOf(view, action);
      if (!input) return null;
      let choices: AccountChoices;
      try {
        choices = await read(view, company);
      } catch {
        return refused(
          'The accounts of this company could not be read. You may not hold the permission to choose accounts for it.',
        );
      }
      const choice = resolveAccountChoice(
        choices,
        (inputs[input.role] ?? '').trim(),
        (inputs[input.account] ?? '').trim(),
      );
      if ('refusal' in choice) return refused(choice.refusal);
      return {
        kind: 'reviewed',
        inputs: {
          [input.role]: choice.roleId,
          [input.account]: choice.token,
        },
        shown: {
          [input.role]: choice.shownUse,
          [input.account]: choice.shownAccount,
        },
      };
    },
  };
}
