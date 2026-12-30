/**
 * BOOKS-IN-1, part 2: a shop that moves over from other books: its open bills
 * (MOVE-IN-1), and the pages that take its accounts and its balances, as the
 * Customize form offers them. Accounts, names and amounts are invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { fileImportOffers } from '../../packages/customization/src/change-kinds/declare-file-import.js';
import {
  fileImportDeclarations,
  importIdOf,
} from '../../packages/canonical-model/src/file-import.js';
import { COMPANY } from '../agent/agent-world.js';
import { asDrafted } from './as-drafted.js';
import { pageFrom } from './books-in-designs.js';
import { jobsOf, type Page } from './file-jobs-world.js';
import { MOVE_IN_STEPS, openBills } from './move-in-design.js';
import { moveInWorld } from './move-in-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { composeSteps } from './three-in-one-setup.js';
import { pageText } from './visible-text.js';
import { workbook } from './workbook.js';

const NS = 'northstar.app';
export const JOURNAL = 'bookkeeping_draft';
export const COMPANIES = 'legal_entity';
export const OLD_BOOKS = `${JOURNAL}|Old books by month`;
/** What a customer paid and is not used yet: open as well when books start. */
export const PAYMENT = 'custom_customer_payments';
type Json = Record<string, unknown>;

/** The page a step of the catalogue starts with, as the form sends it back. */
export const pageStep = (local: string, kind?: string) => ({
  name: `Rows for ${local} ${kind ?? ''}`,
  draft: (authored: Json) => {
    const offer = fileImportOffers(authored).find(
      (one) =>
        one.entityId === `${NS}:entity.${local}` &&
        one.step?.kind === kind &&
        one.step !== undefined &&
        !one.page &&
        !one.off,
    );
    assert.ok(offer, `${local} offers no page ${kind ?? ''}`);
    return asDrafted(authored, pageFrom(offer));
  },
});
let made: ReturnType<typeof composeSteps> | undefined;
export const movingOverDesign = () =>
  (made ??= composeSteps([
    ...MOVE_IN_STEPS,
    openBills(PAYMENT),
    pageStep(COMPANIES),
    pageStep(JOURNAL, 'openBooks'),
    pageStep(JOURNAL, 'oldBooks'),
  ] as Parameters<typeof composeSteps>[0]));

type Cell = string;
export const listOf = (rows: readonly (readonly Cell[])[]) =>
  workbook([{ name: 'List', rows }]);
export type MovingOver = Awaited<ReturnType<typeof worldOf>>;

export const withMovingOver = (
  slug: string,
  run: (w: MovingOver) => Promise<void>,
  design = movingOverDesign(),
  place?: Parameters<typeof moveInWorld>[4],
) =>
  withEphemeralPostgres(
    slug,
    async ({ connection, pool }) => {
      const w = await moveInWorld(
        connection as never,
        pool,
        slug,
        design,
        place,
      );
      const authored = structuredClone(design.authored);
      place?.(authored);
      try {
        await run(
          worldOf(
            w,
            fileImportDeclarations(authored).map((one) => ({
              id: importIdOf(one),
              ...(one.title && { title: one.title }),
            })),
          ),
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );

export function worldOf(
  w: Awaited<ReturnType<typeof moveInWorld>>,
  pages: readonly { readonly id: string; readonly title?: string }[] = [],
) {
  const { app, pool, scope } = w;
  /** The page of a list; `list|title` names one of several. */
  const pageOf = (list: string, company: string) => {
    const [local, title] = list.split('|');
    const page = title && pages.find((one) => one.title === title);
    assert.ok(!title || page, `no page is called ${list}`);
    return new URLSearchParams({
      importFile: `${NS}:surface.${local!}_list`,
      importCompany: company,
      ...(page && { importPage: page.id }),
    }).toString();
  };
  const jobs = jobsOf({
    f: { app },
    importPath: (list: string, company: string = COMPANY) =>
      `/?${pageOf(list, company)}`,
    get: async (path: string, actor = 'manager') => {
      const answer = await fetch(app.baseUrl + path, {
        headers: { cookie: `northstar-demo-actor=${actor}` },
      });
      return { status: answer.status, html: await answer.text() };
    },
    post: async (
      list: string,
      form: Record<string, string>,
      actor = 'manager',
      company: string = COMPANY,
    ) => {
      const answer = await fetch(`${app.baseUrl}/?${pageOf(list, company)}`, {
        method: 'POST',
        headers: {
          cookie: `northstar-demo-actor=${actor}`,
          'sec-fetch-site': 'same-origin',
        },
        body: new URLSearchParams(form),
      });
      return { status: answer.status, html: await answer.text() };
    },
  } as unknown as Parameters<typeof jobsOf>[0]);
  type How = { actor?: 'manager' | 'buyer'; company?: string };
  const told = <P extends Page>(page: P) => ({
    ...page,
    text: pageText(
      /<main[\s\S]*<\/main>/u.exec(page.html)?.[0] ?? page.html,
    ).replace(/\s+/gu, ' '),
  });
  /** The form of the columns again, with what is said now. */
  const says = async (
    list: string,
    page: Page,
    more: Record<string, string> = {},
    how: How = {},
  ) =>
    told(
      await jobs.settle(
        list,
        await jobs.postForm(
          list,
          {
            ...jobs.columnsOf(page.html),
            ...Object.fromEntries(
              [...page.html.matchAll(/name="(currency-\d+)"/gu)].map(
                ([, name]) => [name!, 'CAD'],
              ),
            ),
            ...more,
          },
          how,
        ),
        how,
      ),
    );
  const brought = async (
    list: string,
    rows: readonly (readonly Cell[])[],
    more: Record<string, string> = {},
    how: How = {},
  ) =>
    says(
      list,
      await jobs.upload(list, listOf(rows), 'old.xlsx', how),
      more,
      how,
    );
  const begun = async (
    list: string,
    page: Awaited<ReturnType<typeof says>>,
    how: How = {},
  ) =>
    told(
      await jobs.settle(
        list,
        await jobs.pressJob(list, page, 'begin', how),
        how,
      ),
    );
  /** Takes a list back, from the page of its own job. */
  const back = async (list: string, jobId: string) => {
    const page = await jobs.look(list, jobId);
    const asked = await jobs.pressJob(list, page, 'undo');
    const review = told(asked).text;
    const done = told(
      await jobs.settle(list, await jobs.pressJob(list, asked, 'begin')),
    );
    return { ...done, review };
  };
  const asOwner = async <T extends object>(
    sql: string,
    values: readonly unknown[] = [],
  ) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [...scope],
      );
      const { rows } = await client.query<T>(sql, [...values]);
      await client.query('COMMIT');
      return rows;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  /** The page of a list as it opens. */
  const start = async (list: string, how: How = {}) => {
    const answer = await fetch(
      `${app.baseUrl}/?${pageOf(list, how.company ?? COMPANY)}`,
      {
        headers: { cookie: `northstar-demo-actor=${how.actor ?? 'manager'}` },
      },
    );
    return told({ status: answer.status, html: await answer.text() });
  };
  return {
    ...w,
    start,
    listUrl: (list: string) =>
      `${app.baseUrl}/?${new URLSearchParams({ surface: `${NS}:surface.${list}_list` }).toString()}`,
    jobs,
    told,
    says,
    brought,
    begun,
    back,
    asOwner,
    put: (code: string, kind: string, label: string, active = true) =>
      asOwner(
        `SELECT north_star_internal.ledger_put_account($1,coalesce((SELECT account_id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2),$6),$2,$3,$4,$5)`,
        [
          COMPANY,
          code,
          `northstar.ledger:role.${kind}`,
          label,
          active,
          randomUUID(),
        ],
      ),
    chart: () =>
      asOwner<{ code: string; kind: string; label: string; active: boolean }>(
        `SELECT account_code AS code, split_part(kind_role_id,':role.',2) AS kind, label, active FROM platform.ledger_accounts WHERE company_id=$1 ORDER BY 1`,
        [COMPANY],
      ),
    /** The entries of the kind opening that a journal made: number, day, reason. */
    openings: (company: string = COMPANY) =>
      asOwner<{ day: string; reason: string; lines: number; linked: boolean }>(
        `SELECT x.accounting_date::text AS day, x.reason_code AS reason, x.reverses_entry_id IS NOT NULL AS linked,
                (SELECT count(*)::integer FROM platform.ledger_lines l WHERE l.entry_id=x.entry_id) AS lines
           FROM platform.ledger_entries x WHERE x.company_id=$1 AND x.reason_code LIKE 'opening.%' ORDER BY x.entry_number`,
        [company],
      ),
  };
}
/** The answers to the words of a list: the choice of each, by the word. */
export function chooses(
  html: string,
  by: Readonly<Record<string, string>>,
): Record<string, string> {
  const answers: Record<string, string> = {};
  for (const [, at, word] of html.matchAll(
    /name="meanWord-(\d+)" value="([^"]*)"/gu,
  ))
    if (word! in by) answers[`means-${at!}`] = by[word!]!;
  return answers;
}
