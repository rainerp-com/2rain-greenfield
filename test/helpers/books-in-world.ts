/**
 * BOOKS-IN-1: a company with books whose journals take a list of entries, as the
 * Customize form offers it, and the pages that bring one in. Accounts, names and
 * amounts are invented.
 */
import assert from 'node:assert/strict';

import {
  fileImportOffers,
  type FileImportOffer,
} from '../../packages/customization/src/change-kinds/declare-file-import.js';
import { asDrafted } from './as-drafted.js';
import { visibleText } from './visible-text.js';
import { jobsOf } from './file-jobs-world.js';
import {
  booksAuthored,
  DRAFT,
  NS,
  withMonthlyBooks,
  type Json,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';
import { COMPANY } from '../agent/agent-world.js';

export const JOURNAL = 'bookkeeping_draft';

/** The page an offer starts with, as the form of Customize sends it back. */
export function pageFrom(offer: FileImportOffer, more: Json = {}): Json {
  const { starts, entityId, step, columns } = offer;
  assert.ok(starts, `${entityId} starts with no page`);
  const label = (id: string) => columns.find((c) => c.column === id)!;
  return {
    kind: 'declareFileImport',
    entity: entityId,
    take: true,
    ...(step && { step: step.operationId }),
    title: starts.title,
    buttonText: starts.button,
    columns: starts.columns!.map(({ column }) => column),
    names: starts
      .columns!.flatMap(({ column, label: own }) =>
        own ? [`${label(column).label} = ${own}`] : [],
      )
      .join('\n'),
    same: starts.same!.columns,
    ifSame: starts.same!.then,
    ...(starts.lines && { lineType: starts.lines.entityId }),
    ...(starts.sides && {
      sideAmount: starts.sides.amount,
      side: starts.sides.side,
    }),
    ...(starts.fixed && {
      every: starts.fixed
        .map(
          ({ column, value }) =>
            `${label(column).label} = ${label(column).options!.find(({ optionId }) => optionId === value)!.label}`,
        )
        .join('\n'),
    }),
    ...more,
  };
}
export function entriesPage(
  chain: readonly Json[] = [],
  more: Json = {},
): Json {
  const authored = booksAuthored(chain);
  const offer = fileImportOffers(authored).find(
    (one) => one.entityId === DRAFT && one.step && !one.page,
  );
  assert.ok(offer, 'journals take no list');
  return asDrafted(authored, pageFrom(offer, more));
}

export type BooksInWorld = MonthlyBooksWorld &
  ReturnType<typeof jobsOf> &
  ReturnType<typeof readsOf>;
export const withBooksIn = (
  slug: string,
  chain: readonly Json[],
  run: (w: BooksInWorld) => Promise<void>,
) =>
  withMonthlyBooks(slug, chain, (w) =>
    run({ ...w, ...jobsOf(shopLike(w)), ...readsOf(w) }),
  );

/** What the pages of a file ask of a world. */
const shopLike = (w: MonthlyBooksWorld) => {
  const base = w.app.baseUrl;
  const importPath = (list: string, company: string = COMPANY) =>
    `/?${new URLSearchParams({
      importFile: `${NS}:surface.${list}_list`,
      importCompany: company,
    }).toString()}`;
  const headers = (actor: string) => ({
    cookie: `northstar-demo-actor=${actor}`,
    'sec-fetch-site': 'same-origin',
  });
  const answer = async (response: Response) => ({
    status: response.status,
    html: await response.text(),
  });
  return {
    f: { app: w.app },
    importPath,
    get: async (path: string, actor = 'manager') =>
      answer(await fetch(base + path, { headers: headers(actor) })),
    post: async (
      list: string,
      form: Record<string, string>,
      actor = 'manager',
      company?: string,
    ) =>
      answer(
        await fetch(base + importPath(list, company), {
          method: 'POST',
          headers: {
            ...headers(actor),
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams(form).toString(),
        }),
      ),
  } as unknown as Parameters<typeof jobsOf>[0];
};

function readsOf(w: MonthlyBooksWorld) {
  return {
    importPath: (list: string, company?: string) =>
      shopLike(w).importPath(list, company),
    get: (path: string, actor?: string) =>
      shopLike(w).get(path, actor as never),
    /** Every account in minor units, debit above nothing. */
    balances: async (company: string = COMPANY, through = '9999-12-31') =>
      Object.fromEntries(
        (
          await w.asOwner<{ code: string; amount: string }>(
            `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS amount
               FROM platform.ledger_lines l
               JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
               JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
              WHERE l.company_id = $1 AND x.accounting_date <= $2::date GROUP BY 1 ORDER BY 1`,
            [company, through],
          )
        ).map(({ code, amount }) => [code, amount]),
      ),
    entryCount: async (company: string = COMPANY) =>
      Number(
        (
          await w.asOwner<{ n: string }>(
            'SELECT count(*)::text AS n FROM platform.ledger_entries WHERE company_id = $1',
            [company],
          )
        )[0]!.n,
      ),
  };
}
export const words = (html: string) =>
  visibleText(
    (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html).replaceAll('<', ' <'),
  )
    .replace(/\s+/gu, ' ')
    .trim();
