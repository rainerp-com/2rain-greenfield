/**
 * BOOKS-HANDS-1: in which currencies a company keeps its books, as this person
 * may know it. Nothing is declared for it: the books hold it. First what was
 * booked on the company's own cash and bank accounts, for who may post a
 * journal; else the balance sheet, for who may read the books. Both ask that
 * right themselves; who has neither is told nothing.
 */
import type { Pool } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { JOURNAL_ENGINE } from '../../canonical-model/src/journal-engine.js';
import {
  parsePinnedOperationCatalog,
  type CashAccountChoice,
} from '../../runtime/src/semantic-operation-gateway.js';
import { withTrustedRequestRead } from './request-context.js';

/** A cash or bank account of the company, and what was ever booked on it. */
export interface MoneyAccount {
  readonly code: string;
  readonly label: string;
  readonly holds: readonly string[];
}
export interface BooksMoney {
  readonly currencies: readonly string[];
  readonly accounts: readonly MoneyAccount[];
}
interface Told {
  readonly accounts?: readonly MoneyAccount[];
}
interface Statement {
  readonly rows?: readonly { readonly currency_code?: string }[];
}

export const booksMoney =
  (pool: Pool) =>
  async (view: RequestRuntimeView, company: string): Promise<BooksMoney> => {
    const posts = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).filter(
      (op) =>
        op.lifecycle === 'active' &&
        'documentPosting' in op &&
        op.documentPosting?.engine === JOURNAL_ENGINE,
    );
    return withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const found = new Set<string>();
        const accounts = new Map<string, MoneyAccount>();
        for (const { operationId } of posts) {
          const { rows } = await client.query<{ told: Told | null }>(
            "SELECT platform.ledger_own_money($1,$2,$3,'') AS told",
            [view.release.releaseId, operationId, company],
          );
          for (const account of rows[0]?.told?.accounts ?? []) {
            accounts.set(account.code, account);
            for (const code of account.holds) found.add(code);
          }
        }
        if (!found.size) {
          const { rows } = await client.query<{ told: Statement | null }>(
            "SELECT platform.ledger_statement_page($1,$2,$3,$4,'balance',NULL,NULL,NULL,NULL) AS told",
            [
              company,
              view.release.releaseId,
              view.pointer.fence,
              view.entryPolicyVersion,
            ],
          );
          for (const { currency_code: code } of rows[0]?.told?.rows ?? [])
            if (code) found.add(code);
        }
        return {
          currencies: [...found].sort(),
          accounts: [...accounts.values()],
        };
      },
    );
  };

/**
 * The cash and bank accounts an Issue of money may name, by number and name:
 * the same database read its review offers a person, under the same right.
 */
export const moneyAccounts =
  (pool: Pool) =>
  async (
    view: RequestRuntimeView,
    operationId: string,
    company: string,
  ): Promise<readonly string[]> => {
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{
          choices:
            | readonly (CashAccountChoice & { readonly roleId?: string })[]
            | null;
        }>('SELECT platform.open_item_cash_choices($1,$2,$3) AS choices', [
          view.release.releaseId,
          operationId,
          company,
        ]),
    );
    // With a kind of its own it is an account a line may say, not this one.
    return (rows[0]?.choices ?? [])
      .filter(({ roleId }) => roleId === undefined)
      .map(({ code, label }) => `${code} ${label}`);
  };

/** An account of a company, as a line of a journal names it. */
export interface BooksAccount {
  readonly accountId: string;
  readonly code: string;
  readonly label: string;
}
/** At most as many accounts as the report shows at zero (0106). */
const MOST_ACCOUNTS = 500;
const AT_ONCE = 50;

/**
 * SAY-ENTRY-1: every account of the company, for who may read its books: the
 * trial balance with its empty accounts, which asks that right itself. Null for
 * who may not, and where there are more than it shows.
 */
export const booksAccounts =
  (pool: Pool) =>
  async (
    view: RequestRuntimeView,
    company: string,
    currency: string,
  ): Promise<readonly BooksAccount[] | null> =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const found = new Map<string, BooksAccount>();
        let seek: string | null = null;
        for (;;) {
          const answer: { rows: { told: AccountsPage | null }[] } =
            await client.query(
              "SELECT platform.ledger_report_page($1,$2,$3,$4,false,NULL,NULL,NULL,$5,true,'ordinary',$6,$7) AS told",
              [
                company,
                view.release.releaseId,
                view.pointer.fence,
                view.entryPolicyVersion,
                currency,
                seek,
                AT_ONCE,
              ],
            );
          const page: readonly AccountRow[] | undefined =
            answer.rows[0]?.told?.rows;
          if (!page || found.size > MOST_ACCOUNTS) return null;
          for (const { account_id, code, label } of page.slice(0, AT_ONCE))
            if (account_id)
              found.set(code, { accountId: account_id, code, label });
          const last: AccountRow | undefined =
            page.length > AT_ONCE ? page[AT_ONCE - 1] : undefined;
          if (!last) return [...found.values()];
          seek = JSON.stringify([
            last.currency_code,
            last.account_id === null,
            last.code,
            last.account_id ?? '',
          ]);
        }
      },
    );
interface AccountRow {
  readonly currency_code: string;
  readonly account_id: string | null;
  readonly code: string;
  readonly label: string;
}
interface AccountsPage {
  readonly rows?: readonly AccountRow[];
}
