import type { Pool } from 'pg';

import { accountKindLabel } from '../../canonical-model/src/account-kinds.js';
import { LEDGER_MAP_PUT_CAPABILITY } from '../../canonical-model/src/open-item.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  accountLeaves,
  accountNameProblem,
  type AccountBeside,
} from './account-name-words.js';
import { bankStepInputs, type BoundAction } from './bank-completion-review.js';
import { withTrustedRequestRead } from './request-context.js';
import type { TaskInputReview } from './stock-setup-review.js';

/**
 * RULE-ACCOUNT-1: what a person reads before they say which account of a kind is
 * used. They pick the account by its number; its kind and the version of the names
 * are worked out here and bound by the yes, so of two people at once the second is
 * told. The ledger refuses all of it again by itself.
 */
interface Read {
  /** Null where the company has no books. */
  readonly version: string | null;
  readonly account: {
    readonly id: string;
    readonly code: string;
    readonly label: string;
    readonly roleId: string;
    readonly active: boolean;
    readonly kept: boolean;
  } | null;
  /** Why the ledger would refuse it, by its code. */
  readonly problem: string | null;
  /** Other accounts that papers settle and that hold something, where this one does too. */
  readonly beside: readonly AccountBeside[];
  readonly inUse: number;
  readonly named: readonly {
    readonly currency: string | null;
    readonly code: string;
    readonly label: string;
  }[];
  /** What each currency of the company finds now; none where its books have no currency. */
  readonly today: readonly Today[];
}
interface Today {
  readonly currency: string;
  /** Null where none is found. */
  readonly code: string | null;
  readonly label: string | null;
  readonly named: boolean;
  /** Where none is named: how many fit. */
  readonly choices: number;
  readonly off: boolean;
  readonly misfit: boolean;
  readonly aside: boolean;
}
/** A tax has an account for each rate, which is said where the rates are. */
const BY_RATE = /role\.tax_(?:payable|recoverable)$/u;
const refused = (message: string): TaskInputReview => ({
  kind: 'refused',
  message,
});

const nameOf = (one: { code: string | null; label: string | null }) =>
  `${one.code!} ${one.label!}`;
/** What books in one currency now and names no account, or why it is refused. */
const findsNow = (one: Today): string => {
  if (one.code === null)
    return one.choices > 1
      ? `None was said, and ${String(one.choices)} accounts are in use for it, so what named none was refused`
      : 'None was said and none in use takes it, so it was refused';
  if (one.off)
    return `${nameOf(one)}, which is switched off, so it was refused`;
  if (one.misfit)
    return `${nameOf(one)}, which does not take it, so it was refused`;
  if (one.aside)
    return `None was said; ${nameOf(one)} is the only one in use, but it is set aside for amounts between your own companies, so what named none was refused`;
  return one.named
    ? nameOf(one)
    : `None was said; ${nameOf(one)} is the only one in use`;
};
const isFound = (one: Today) =>
  one.code !== null && !one.off && !one.misfit && !one.aside;

export function accountNameReview(pool: Pool) {
  return {
    suggestions: async () => null,
    async review(
      view: RequestRuntimeView,
      action: BoundAction,
      company: string,
      inputs: Readonly<Record<string, string>>,
    ): Promise<TaskInputReview | null> {
      const inputOf = bankStepInputs(view, action, LEDGER_MAP_PUT_CAPABILITY);
      if (!inputOf) return null;
      const input = (argument: string) => inputOf.get(argument) ?? argument;
      const code = (inputs[input('accountId')] ?? '').trim();
      const currency = (inputs[input('currency')] ?? '').trim() || null;
      const told = (
        await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            client.query<{ told: Read | null }>(
              'SELECT platform.ledger_account_name_read($1,$2,$3) AS told',
              [company, code, currency],
            ),
        )
      ).rows[0]!.told;
      if (!told)
        return refused('You may not set up the books of this company.');
      const { account, version, named, inUse, today, problem } = told;
      if (!account || version === null)
        return refused(
          code
            ? `This company has no account ${code}.`
            : 'Say which account is used.',
        );
      const name = `${account.code} ${account.label}`;
      const kind = accountKindLabel(account.roleId.split('role.').at(-1)!);
      if (!account.active)
        return refused(`Account ${name} is switched off. Switch it on first.`);
      if (BY_RATE.test(account.roleId))
        return refused(
          `Account ${name} is for a tax. Which account a tax goes to is said with the tax itself, on the page “Sales tax”.`,
        );
      if (account.kept)
        return refused(
          `Account ${name} is written by the stock of the company alone, so nothing else can book on it.`,
        );
      if (problem)
        return refused(
          accountNameProblem(problem) ??
            'The books refuse this account for its kind. Nothing was changed.',
        );
      const own = new Set(named.map((one) => one.currency));
      // One currency's own name goes before the one for all of them.
      const changes = (one: Today) =>
        currency === null ? !own.has(one.currency) : one.currency === currency;
      const moved = today.filter(changes);
      const before = named.find((one) => one.currency === currency);
      const now =
        moved.length > 0
          ? [...new Set(moved.map(findsNow))].length === 1
            ? findsNow(moved[0]!)
            : moved.map((one) => `${one.currency}: ${findsNow(one)}`).join('. ')
          : before
            ? nameOf(before)
            : inUse > 1
              ? `None was said, and ${String(inUse)} accounts are in use for it, so what named none was refused`
              : 'None was said; it is the only one in use';
      const stays = today.filter((one) => !changes(one));
      return {
        kind: 'reviewed',
        inputs: {
          [input('accountId')]: account.id,
          [input('roleId')]: account.roleId,
          [input('expectedVersion')]: version,
        },
        shown: {
          [input('accountId')]: name,
          [input('roleId')]: kind,
          [input('expectedVersion')]: now,
        },
        notice: [
          `From now on whatever books on “${kind}”${currency ? ` in ${currency}` : ''} and names no account goes to ${name}: papers, and the rules of the company.`,
          ...told.beside.map((one) => accountLeaves(one, name)),
          ...stays.map((one) =>
            isFound(one)
              ? `Amounts in ${one.currency} still go to ${nameOf(one)}${own.has(one.currency) ? ', which was said for that currency' : ''}.`
              : `Amounts in ${one.currency} still find no account and are refused: ${findsNow(
                  one,
                )
                  .replace(/^N/u, 'n')
                  .replace(/, so .*refused$/u, '')}.`,
          ),
          'What is booked stays where it is, and taking it back goes to the account it was booked on.',
        ].join(' '),
      };
    },
  };
}
