/**
 * BOOKS-EASE-1: the ledger's half of the list of its accounts. The trial balance
 * and the kinds are read by the functions the statements use, which ask the
 * person's right themselves; nothing here decides one, and nothing is written.
 */
import { z } from 'zod';

import {
  ACCOUNTS_COLUMNS as C,
  ACCOUNTS_PROVIDER,
  MOST_ACCOUNTS,
} from '../../canonical-model/src/accounts-source.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineRelation,
} from './engine-source-reads.js';
import { groupOf, type GroupedAccount } from './ledger-groups.js';
import { bankDecimal } from './bank-completion-review.js';
import { withTrustedRequestRead } from './request-context.js';

const Row = z.object({
  account_id: z.uuid().nullable(),
  code: z.string(),
  label: z.string(),
  class: z.enum(['asset', 'liability', 'equity', 'income', 'expense']),
  currency_code: z.string(),
  minor_unit: z.number(),
  dr: z.string(),
  cr: z.string(),
});
const Page = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('narrow') }),
  z.object({ kind: z.literal('page'), rows: z.array(Row) }),
]);
type Account = z.infer<typeof Row>;
const PAGE = 50;
/** An account that never held anything is only told in some currency. */
const ANY_CURRENCY = 'CAD';
/** These stand above zero on the debit side. */
const DEBIT: ReadonlySet<string> = new Set(['asset', 'expense']);

async function accounts({
  pool,
  view,
  company,
}: EnginePrepareAsk): Promise<EngineRelation> {
  const access = [
    company,
    view.release.releaseId,
    view.pointer.fence,
    view.entryPolicyVersion,
  ];
  const read = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client): Promise<EngineRelation | readonly [Account[], unknown]> => {
      const pages = async (unit: string | null, all: boolean) => {
        const found: Account[] = [];
        for (;;) {
          const last = found.at(-1);
          const { answer } = (
            await client.query<{ answer: unknown }>(
              "SELECT platform.ledger_report_page($1,$2,$3,$4,false,NULL,NULL,NULL,$5,$6,'ordinary',$7,$8) AS answer",
              [
                ...access,
                unit,
                all,
                last
                  ? JSON.stringify([
                      last.currency_code,
                      last.account_id === null,
                      last.code,
                      last.account_id ?? '',
                    ])
                  : null,
                PAGE,
              ],
            )
          ).rows[0]!;
          if (answer === null) return 'refused' as const;
          const page = Page.parse(answer);
          if (page.kind === 'narrow' || found.length > MOST_ACCOUNTS * 4)
            return 'tooMany' as const;
          found.push(...page.rows.slice(0, PAGE));
          if (page.rows.length <= PAGE) return found;
        }
      };
      const holding = await pages(null, false);
      if (typeof holding === 'string') return { kind: holding };
      const empty = await pages(
        holding[0]?.currency_code ?? ANY_CURRENCY,
        true,
      );
      if (typeof empty === 'string') return { kind: empty };
      const held = new Set(holding.map((one) => one.account_id));
      const { kinds } = (
        await client.query<{ kinds: unknown }>(
          'SELECT platform.ledger_account_kinds($1,$2,$3,$4) AS kinds',
          access,
        )
      ).rows[0]!;
      return [
        [
          ...holding,
          ...empty.filter((one) => !held.has(one.account_id)),
        ].filter((one) => one.account_id !== null),
        kinds,
      ];
    },
  );
  if (!Array.isArray(read)) return read as EngineRelation;
  const [found, told] = read as readonly [Account[], unknown];
  const kinds = z.record(z.uuid(), z.string()).catch({}).parse(told);
  if (new Set(found.map((one) => one.account_id)).size > MOST_ACCOUNTS)
    return { kind: 'tooMany' };
  return {
    kind: 'rows',
    rows: found.map((one) => {
      const role = kinds[one.account_id!] ?? '';
      const net = BigInt(one.dr) - BigInt(one.cr);
      const holds = net !== 0n;
      return {
        rowId: `${one.account_id!}/${one.currency_code}`,
        values: {
          [C.code]: one.code,
          [C.account]: `${one.code} ${one.label}`,
          [C.kind]: role.split(':role.')[1] ?? '',
          [C.group]: groupOf({
            class: one.class as GroupedAccount['class'],
            group: role,
          }),
          [C.currency]: holds ? one.currency_code : null,
          [C.holds]: holds
            ? bankDecimal(
                String(DEBIT.has(one.class) ? net : -net),
                one.minor_unit,
              )
            : null,
        },
      };
    }),
  };
}

registerEngineSourceReader({
  provider: ACCOUNTS_PROVIDER,
  prepare: accounts,
});
