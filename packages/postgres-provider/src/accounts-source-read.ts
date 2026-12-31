/**
 * BOOKS-EASE-1: the ledger's half of the list of its accounts (0434). Their
 * number, name, kind and use come from one function that no entry makes longer;
 * what they hold comes from the trial balance, and where that is too much to
 * read now the list stands without amounts and says so. Both functions ask the
 * person's right themselves. Nothing here decides one, and nothing is written.
 */
import { z } from 'zod';

import {
  ACCOUNTS_COLUMNS as C,
  ACCOUNTS_PROVIDER,
  CURRENCIES_SOURCE,
  MOST_ACCOUNTS,
} from '../../canonical-model/src/accounts-source.js';
import { STORED_CURRENCY_CODES } from '../../canonical-model/src/logical-field.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registerEngineSourceReader,
  type EnginePrepareAsk,
  type EngineRelation,
  type EngineRow,
} from './engine-source-reads.js';
import { groupOf } from './ledger-groups.js';
import { bankDecimal } from './bank-completion-review.js';
import { withTrustedRequestRead } from './request-context.js';

const Listed = z.object({
  started: z.boolean(),
  accounts: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      label: z.string(),
      kind: z.string(),
      class: z.enum(['asset', 'liability', 'equity', 'income', 'expense']),
      active: z.boolean(),
    }),
  ),
});
const Held = z.object({
  account_id: z.uuid().nullable(),
  code: z.string(),
  currency_code: z.string(),
  minor_unit: z.number(),
  dr: z.string(),
  cr: z.string(),
});
const Page = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('narrow') }),
  z.object({ kind: z.literal('page'), rows: z.array(Held) }),
]);
interface Told {
  readonly rowId: string;
  readonly values: EngineRow;
}
const PAGE = 50;
/** These stand above zero on the debit side. */
const DEBIT: ReadonlySet<string> = new Set(['asset', 'expense']);
export const NO_AMOUNTS =
  'What the accounts hold is too much to read just now, so they stand without amounts.';
export const NOT_STARTED =
  'The books of this company have not started. Set their first day first.';

async function accounts({
  pool,
  view,
  company,
  declared,
}: EnginePrepareAsk): Promise<EngineRelation> {
  // Who may not see what an account holds is not told its currencies either:
  // for them each account is one row.
  const figures =
    declared?.columns.some(({ columnId }) => columnId === C.holds) !== false;
  const access = [
    company,
    view.release.releaseId,
    view.pointer.fence,
    view.entryPolicyVersion,
  ];
  return withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client): Promise<EngineRelation> => {
      const { told } = (
        await client.query<{ told: unknown }>(
          'SELECT platform.ledger_account_list($1,$2,$3,$4) AS told',
          access,
        )
      ).rows[0]!;
      if (told === null) return { kind: 'refused' };
      const listed = Listed.parse(told);
      if (listed.accounts.length > MOST_ACCOUNTS) return { kind: 'tooMany' };
      const holds = new Map<string, z.infer<typeof Held>[]>();
      let amounts = true;
      for (
        let last: z.infer<typeof Held> | undefined;
        figures && listed.started;
      ) {
        const { answer } = (
          await client.query<{ answer: unknown }>(
            "SELECT platform.ledger_report_page($1,$2,$3,$4,false,NULL,NULL,NULL,NULL,false,'ordinary',$5,$6) AS answer",
            [
              ...access,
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
        const page = Page.safeParse(answer);
        if (!page.success || page.data.kind === 'narrow') {
          amounts = false;
          holds.clear();
          break;
        }
        const rows = page.data.rows.slice(0, PAGE);
        for (const row of rows)
          if (row.account_id)
            holds.set(row.account_id, [
              ...(holds.get(row.account_id) ?? []),
              row,
            ]);
        if (page.data.rows.length <= PAGE) break;
        last = rows.at(-1);
      }
      return {
        kind: 'rows',
        said: [
          ...(listed.started ? [] : [NOT_STARTED]),
          ...(amounts ? [] : [NO_AMOUNTS]),
        ],
        rows: listed.accounts.flatMap((one): Told[] => {
          const values = {
            [C.code]: one.code,
            [C.account]: `${one.code} ${one.label}`,
            [C.kind]: one.kind,
            [C.group]: groupOf({
              class: one.class,
              group: `northstar.ledger:role.${one.kind}`,
            }),
            [C.inUse]: String(one.active),
            [C.currency]: null,
            [C.holds]: null,
          };
          const held = holds.get(one.id) ?? [];
          return held.length
            ? held.map((each) => {
                const net = BigInt(each.dr) - BigInt(each.cr);
                return {
                  rowId: `${one.id}/${each.currency_code}`,
                  values: {
                    ...values,
                    [C.currency]: each.currency_code,
                    [C.holds]: bankDecimal(
                      String(DEBIT.has(one.class) ? net : -net),
                      each.minor_unit,
                    ),
                  },
                };
              })
            : [{ rowId: one.id, values }];
        }),
      };
    },
  );
}

/** What the books can be kept in, for whoever may read their journals. */
const currencies = ({ pool, view, company }: EnginePrepareAsk) =>
  withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client): Promise<EngineRelation> => {
      const { may } = (
        await client.query<{ may: boolean | null }>(
          'SELECT platform.ledger_report_access($1,$2,$3,$4) AS may',
          [
            company,
            view.release.releaseId,
            view.pointer.fence,
            view.entryPolicyVersion,
          ],
        )
      ).rows[0]!;
      return may === true
        ? {
            kind: 'rows',
            rows: STORED_CURRENCY_CODES.map((code) => ({
              rowId: code,
              values: { [C.currency]: code },
            })),
          }
        : { kind: 'refused' };
    },
  );

registerEngineSourceReader({
  provider: ACCOUNTS_PROVIDER,
  prepare: (asked) =>
    asked.sourceId === CURRENCIES_SOURCE ? currencies(asked) : accounts(asked),
});
