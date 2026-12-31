/**
 * BANK-RULES-1: the accounts a rule names, as this company has them: what each is
 * called, and whether an entry may be booked on it by hand. The database tells it
 * only to who posts entries there.
 */
import type { Pool } from 'pg';

import type { RowRule } from '../../canonical-model/src/row-rule.js';
import type { EntryBinding } from '../../customization/src/row-rule-learnt.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from './request-context.js';

export interface RowAccount {
  readonly label: string;
  /** Not in use any more; or kept by papers of its own, such as what customers owe. */
  readonly stands: 'open' | 'closed' | 'kept';
}

/** Every account a rule names in what it makes. */
export const accountCodes = (
  { make }: RowRule,
  binding: EntryBinding | null,
): readonly string[] => [
  ...new Set(
    (make.lines?.parts ?? []).flatMap(({ fields }) =>
      fields.flatMap(({ fieldId, value }) =>
        binding && fieldId === binding.roles.account && value.from === 'fixed'
          ? [value.value]
          : [],
      ),
    ),
  ),
];

/** By their numbers; null for who posts no entry in this company. */
export async function rowAccounts(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  codes: readonly string[],
): Promise<ReadonlyMap<string, RowAccount> | null> {
  const { rows } = await withTrustedRequestTransaction(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client) =>
      client.query<{ told: Record<string, RowAccount> | null }>(
        'SELECT platform.row_rule_accounts($1,$2,$3) AS told',
        [company, view.release.releaseId, codes],
      ),
    'read committed',
  );
  const { told } = rows[0]!;
  return told && new Map(Object.entries(told));
}

/** Why an entry on these accounts would be refused here, or null. */
export function accountsProblem(
  codes: readonly string[],
  found: ReadonlyMap<string, RowAccount> | null,
): string | null {
  if (!codes.length) return null;
  if (!found)
    return 'Whether its accounts can be booked on is not shown to you, because you post no entries in this company.';
  const named = (all: readonly string[]) => all.join(', ');
  const of = (test: (one: RowAccount | undefined) => boolean) =>
    codes.filter((code) => test(found.get(code)));
  const none = of((one) => one === undefined);
  const closed = of((one) => one?.stands === 'closed');
  const kept = of((one) => one?.stands === 'kept');
  const says = [
    ...(none.length ? [`This company has no account ${named(none)}.`] : []),
    ...(closed.length
      ? [`Account ${named(closed)} is not in use in this company.`]
      : []),
    ...(kept.length
      ? [
          `Account ${named(kept)} is kept by papers of its own, so nothing is booked on it by hand.`,
        ]
      : []),
  ];
  return says.length ? says.join(' ') : null;
}
