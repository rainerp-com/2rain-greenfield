import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  STOCK_COLUMNS as K,
  UNDATED_TOO,
} from '../../packages/canonical-model/src/stock-sources.js';
import type { PickSheet } from '../../packages/postgres-provider/src/pick-sheet-read.js';
import {
  toTakeRows,
  toTakeSaid,
} from '../../packages/postgres-provider/src/to-take-source.js';
import { buttonStep } from './as-saved.js';
import { base as businessBase } from './combined-business.js';
import { engineHttp, placedButton, pressOnPage } from './engine-press.js';
import { companyPage } from './lot-press.js';
import { MANAGER, type prepareLineStockWorld } from './line-stock-world.js';
import {
  pickListReport,
  sourceReportUrl,
  STOCK_LIST,
} from './source-report-designs.js';
import { words } from './tracked-stock-world.js';

type World = Awaited<ReturnType<typeof prepareLineStockWorld>>;

/** Opened or closed by name with a ruling, as the installer's command does it. */
export async function openDailyStock(
  pool: Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
  kinds: readonly ('lotExpiry' | 'pickList' | 'stockHold' | 'reasonAlone')[],
  opened = true,
): Promise<void> {
  await pool.query(
    "INSERT INTO platform.staff_relying_parties VALUES($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING",
    [scope.tenantId, scope.environmentId],
  );
  await recordStaffKinds(pool, scope as never, opened, {
    kinds,
    ruling: 'test ruling: the owner on daily stock',
  });
}

/** The demo manager also holds the owner seat, under a name of their own. */
export async function managerIsOwner(
  w: Pick<World, 'app'>,
  pool: Pool,
  scope: { readonly tenantId: string; readonly environmentId: string },
): Promise<string> {
  const principal = await w.app.runtime.entry.run(MANAGER, (view) =>
    Promise.resolve(view.principalId),
  );
  const { rows } = await pool.query<{ role: string }>(
    "SELECT role_id AS role FROM platform.current_policy_roles WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL",
    [scope.tenantId, scope.environmentId],
  );
  const role = rows[0]?.role ?? randomUUID();
  if (!rows[0])
    await pool.query(
      "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'staff-owner')",
      [scope.tenantId, scope.environmentId, role],
    );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
    [scope.tenantId, scope.environmentId, principal, role],
  );
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Kim Specimen','attended handoff','active')`,
    [scope.tenantId, scope.environmentId, principal, randomBytes(32)],
  );
  return principal;
}

/** The ready-made pick list as a company adds it: `ship` it, or serve it. */
export const PICKS = pickListReport();
/** Its address, with what a reader asks: days, one place, records without a
 * day too. */
export const pickListUrl = (
  baseUrl: string,
  {
    company = COMPANY,
    undated,
    place,
    record,
    ...days
  }: {
    readonly company?: string;
    readonly from?: string;
    readonly to?: string;
    readonly undated?: '1';
    readonly place?: string;
    /** Only what this record needs. */
    readonly record?: string;
  } = {},
) =>
  sourceReportUrl(baseUrl, PICKS, STOCK_LIST, company, {
    ...(days.from && { from: days.from }),
    ...(days.to && { through: days.to }),
    ...(undated && { also: UNDATED_TOO }),
    ...(place && { only0: place }),
    ...(record && { only1: record }),
  });
/** The page of a company, where an owner says which records take from stock. */
export const toTakeUrl = (baseUrl: string, company: string = COMPANY) =>
  baseUrl + companyPage(company);
/** That button, as a change an owner saves. */
export const TAKES_BUTTON = () =>
  buttonStep('legal_entity', 'takesFromStock').draft(businessBase);

/** The report's rows, as cells in words, each with its kind. */
const cellsOf = (html: string) =>
  [
    ...html.matchAll(
      /<tr[^>]*data-report-line="(group|sum)"[^>]*>([^]*?)<\/tr>/gu,
    ),
  ].map(([, kind, row]) => ({
    kind,
    cells: [...row!.matchAll(/<td[^>]*>([^]*?)<\/td>/gu)].map(([, cell]) => {
      const said = words(cell!).trim();
      return said === 'Not given' ? '' : said;
    }),
  }));
const number = (figure: string) => figure.split(' ')[0]!;
/** PICK-LIST-1. [place, what, needed, there, short, for] of every item shown;
 * "for" says each record with what it takes and which numbers. */
export const sheetRows = (html: string) => {
  const day = (name: string) =>
    new RegExp(` name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1];
  const oneDay = day('from') === day('through');
  const items: string[][] = [];
  let lines: string[] = [];
  let last: string[] | undefined;
  const close = (whole: string[]) => {
    const [place, what, there, , , , needed, , short] = whole;
    items.push([
      place!,
      what!,
      needed!,
      there === 'Not known' ? there : number(there!),
      short === 'Not known' ? short : number(short!),
      lines.join('; '),
    ]);
    lines = [];
    last = undefined;
  };
  for (const { kind, cells } of cellsOf(html)) {
    if (kind === 'sum') {
      close(cells);
      continue;
    }
    if (last && last.slice(0, 3).join('|') !== cells.slice(0, 3).join('|'))
      close(last);
    const [, , , record, on, which, needed, gets] = cells;
    const takes =
      gets === 'Not known'
        ? `needs ${number(needed!)}`
        : `takes ${number(gets!)}${gets === needed ? '' : ` of ${number(needed!)}`}`;
    // "any": goods without lots or numbers, of which none is named.
    const named = which && which !== 'any' ? ` (${which})` : '';
    lines.push(`${record!}${oneDay || !on ? '' : ` ${on}`} ${takes}${named}`);
    last = cells;
  }
  if (last) close(last);
  return items;
};

/** The owner says that the open lines of a type take from stock, in every stage
 * there is. */
export async function takesFromStock(
  w: Pick<World, 'app'>,
  pool: Pool,
  entityId: string,
): Promise<void> {
  const { runtime } = w.app;
  const { tenantId, environmentId } = runtime.identity;
  const scope = { tenantId, environmentId };
  await openDailyStock(pool, scope, ['pickList']);
  await managerIsOwner(w, pool, scope);
  await runtime.entry.run(MANAGER, async (view) => {
    const { dailyStock } = runtime;
    const offer = (await dailyStock.sheet.offers(view, COMPANY)).find(
      (one) => one.entityId === entityId,
    )!;
    for (const refused of [
      await dailyStock.setPart(view, {
        company: COMPANY,
        part: 'pickList',
        itemId: null,
        on: true,
      }),
      await dailyStock.sheet.setSource(
        view,
        COMPANY,
        {
          entityId,
          stages: offer.stages.map(({ id }) => id),
          dayField: null,
          unitPlaces: {},
        },
        true,
      ),
    ])
      assert.equal(refused, null);
  });
}
/** [record, needed, to take now, short] of some records, by the source's own
 * rows of today. */
export async function takesOf(
  w: Pick<World, 'app'>,
  recordIds: readonly string[],
): Promise<(string | null)[][]> {
  const { runtime } = w.app;
  return runtime.entry.run(MANAGER, async (view) => {
    const sheet = await runtime.dailyStock.sheet.sheet(view, COMPANY, {
      from: '2000-01-01',
      to: '2100-01-01',
      undated: true,
    });
    assert.ok(!('withheld' in sheet), JSON.stringify(sheet));
    return toTakeRows(sheet)
      .filter(({ values }) =>
        recordIds.includes(values[K.forRecord]!.split(' ').at(-1)!),
      )
      .map(({ values }) =>
        [K.forName, K.needed, K.gets, K.short].map((id) => values[id]!),
      )
      .toSorted((a, b) => (a[0]! < b[0]! ? -1 : 1));
  });
}

/** The groups of a sheet a reader sees who asked for one place: what has no
 * known place may lie there, so it stays. */
export const ofPlace = (sheet: PickSheet, place: string | null): PickSheet => ({
  ...sheet,
  groups: sheet.groups.filter(
    ({ placeId }) => place === null || placeId === null || placeId === place,
  ),
});
/** What a reader of the source is told, in words. */
export const toldOf = (sheet: PickSheet): string =>
  [
    ...toTakeSaid(sheet),
    ...toTakeRows(sheet).flatMap(({ values }) =>
      [K.place, K.title, K.forName, K.which].map((id) => values[id] ?? ''),
    ),
  ].join(' ');

/** The owner's choice for one record type, pressed as a person does: filled in,
 * read, and the yes. */
export async function choosePicks(
  baseUrl: string,
  type: string,
  choice: { readonly stages: readonly string[]; readonly by?: string } | null,
  {
    cookie = MANAGER.headers.cookie,
    company = COMPANY,
  }: { readonly cookie?: string; readonly company?: string } = {},
) {
  const http = engineHttp(baseUrl, { cookie });
  const { done } = await pressOnPage(
    (form) => http.post(companyPage(company), form),
    placedButton('takesFromStock', 'legal_entity', 'detail'),
    {
      type,
      on: choice ? 'yes' : 'no',
      ...(choice && { stages: choice.stages.join(','), by: choice.by ?? '' }),
    },
  );
  return {
    given: / data-step-done/u.test(done.html),
    said: words(done.html),
    html: done.html,
  };
}
