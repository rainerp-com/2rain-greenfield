/**
 * TAX-BOXES-1: what a company adds to file its tax returns, all of it out of
 * general blocks: a tax form (a report over the tax of the books), a list of the
 * returns, and a button on "Harbour logs", a record type no line of the program
 * knows. Every rate, name and number is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';

import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { isOneOf } from '../../packages/canonical-model/src/source-condition.js';
import {
  TAX_COLUMNS,
  TAX_RETURNS_SOURCE,
  TAX_WEAR_SOURCE,
} from '../../packages/canonical-model/src/tax-sources.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import { READY_SOURCE_REPORTS } from '../../packages/customization/src/ready-source-reports.js';
import {
  draftSourceReport,
  sourceReportTargets,
} from '../../packages/customization/src/report-revision.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { COMPANY } from '../agent/agent-world.js';
import { cellsOf, LOG, logType, type Answered } from './books-gaps-world.js';
import { engineForm, engineHttp } from './engine-press.js';
import { NS } from './open-item-fixture.js';
import { reportRows, sourceReportPatch } from './source-report-designs.js';
import { supplierPaper, TAX_A, taxReportWorld } from './tax-report-world.js';
import { visibleText } from './visible-text.js';

type Json = Record<string, unknown>;
const JOURNALS = `${NS}:surface.bookkeeping_draft_list`;
export const WEAR_LIST = `${NS}:surface.custom_wear_for_tax_classes_and_first_year_list`;
export const RETURNS_LIST = `${NS}:surface.custom_tax_returns_filed_list`;

export interface Added {
  report?: Json;
  file?: string;
  undo?: string;
  listPatches?: readonly Json[];
  /** Two more forms, each of one tax office. */
  wearPatches?: readonly Json[];
  offices?: Readonly<Record<string, Json>>;
}
const formChoices = READY_SOURCE_REPORTS.find(
  ({ id }) => id === 'tax_form',
)!.choices;
type Choices = typeof formChoices;
const formOf = (authored: Json, label: string, choices: Choices): Json =>
  draftSourceReport(
    sourceReportTargets(authored as never),
    JOURNALS,
    label,
    choices,
  ) as unknown as Json;
/** The same form with the rows of one tax office alone. */
const ofOffice = (office: string): Choices => ({
  ...formChoices,
  keep: { where: isOneOf(TAX_COLUMNS.office, [office]) },
});
/** The same form, on which money paid by hand is a box of what is owed. */
function withPayments(): Choices {
  const { rows } = formChoices;
  assert.ok(rows.kind === 'lines');
  return {
    ...formChoices,
    rows: {
      ...rows,
      lines: [
        ...rows.lines.map((line) =>
          line.kind === 'sum' ? { ...line, of: [...line.of, 'paid'] } : line,
        ),
        {
          kind: 'sorted',
          lineId: 'paid',
          label: 'Paid in parts',
          when: { where: isOneOf(TAX_COLUMNS.what, ['byHand']) },
        },
      ],
    },
  };
}
const MORE_FORMS = {
  'Office one': ofOffice('Place 1'),
  'Office two': ofOffice('Place 2'),
  'With payments': withPayments(),
} as const;
/** The three parts a company adds, each off the design as it then is. */
export function taxParts(added: Added) {
  return [
    () => [logType],
    () => supplierPaper('custom_rent_note', 'Rent note', false),
    (authored: Json) => {
      added.report = sourceReportPatch(authored, JOURNALS, {
        ready: 'tax_form',
      });
      return [added.report];
    },
    ...Object.entries(MORE_FORMS).map(
      ([label, choices]) =>
        (authored: Json) => {
          const report = formOf(authored, label, choices);
          added.offices = { ...added.offices, [label]: report };
          return [report];
        },
    ),
    (authored: Json) => {
      const ready = customizationTargets(authored as never).lists.find(
        ({ surfaceId }) => surfaceId === TAX_RETURNS_SOURCE,
      )?.ofSource?.ready?.[0]?.patches as readonly Json[] | undefined;
      assert.ok(ready, 'Customize offers no list of tax returns');
      const buttons = ready.filter(
        ({ kind }) => kind === 'addPopupActionRevision',
      );
      assert.equal(buttons.length, 2, 'the list comes without its buttons');
      added.listPatches = ready;
      return ready;
    },
    (authored: Json) => {
      const ready = customizationTargets(authored as never).lists.find(
        ({ surfaceId }) => surfaceId === TAX_WEAR_SOURCE,
      )?.ofSource?.ready?.[0]?.patches as readonly Json[] | undefined;
      assert.ok(ready, 'Customize offers no wear table');
      added.wearPatches = ready;
      return ready;
    },
    (authored: Json) => {
      const option = allPopupOptions(
        authored as unknown as LayoutDefinition,
      ).find(
        (one) =>
          one.surface === `${NS}:surface.${LOG}_detail` &&
          one.engine?.kind === 'fileTaxReturn',
      );
      assert.ok(option, 'filing cannot be put on a type of our own');
      const button = popupCommand([option], {
        option: popupOptionId(option),
        inputs: option.fields.map(({ id }) => ({
          binding: id,
          source: 'entry',
        })),
        label: 'File this quarter',
      });
      added.file = String(button.actionId);
      return [button];
    },
  ];
}

export async function taxBoxesWorld(
  pool: pg.Pool,
  databaseUrl: string,
  slug: string,
  /** What one test adds beside it. */
  more: Parameters<typeof taxReportWorld>[3] = [],
) {
  const added: Added = {};
  const w = await taxReportWorld(pool, databaseUrl, slug, [
    ...taxParts(added),
    ...more,
  ] as never);
  const base = w.app.baseUrl;
  const headers = (actor: string) => ({
    cookie: `northstar-demo-actor=${actor}`,
  });
  const answered = (answer: { status: number; html: string }): Answered => ({
    ...answer,
    text: visibleText(
      /<main[\s\S]*<\/main>/u.exec(answer.html)?.[0] ?? answer.html,
    ),
  });
  const get = async (url: string, actor = 'manager') => {
    const answer = await fetch(url, { headers: headers(actor) });
    return answered({ status: answer.status, html: await answer.text() });
  };
  const reportUrl = (
    company: string,
    asked: Readonly<Record<string, string>>,
  ) =>
    `${base}/?${new URLSearchParams({
      surface: String(added.report!.reportId).replace(
        ':report.custom_',
        ':surface.custom_report_',
      ),
      [`${NS}:parameter.bookkeeping_draft_list_legal_entity_scope`]: company,
      ...asked,
    }).toString()}`;
  /** The boxes of the form for a period, by their names. */
  const boxes = async (company: string, from: string, through: string) => {
    const page = await get(reportUrl(company, { from, through }));
    assert.equal(page.status, 200, page.text.slice(0, 800));
    return Object.fromEntries(
      reportRows(page.html).map(([name, amount]) => [name!, amount!]),
    );
  };
  /** The rows behind one box. */
  const behind = async (
    company: string,
    from: string,
    through: string,
    line: string,
    actor = 'manager',
  ) => get(reportUrl(company, { from, through, line }), actor);
  const log = randomUUID();
  await w.ok(`${LOG}_create`, {
    recordId: log,
    legalEntityId: COMPANY,
    relations: {},
    values: { [`${NS}:field.${LOG}_name`]: 'High tide' },
  });
  const logPath = `/?${new URLSearchParams({
    surface: `${NS}:surface.${LOG}_detail`,
    record: log,
    [`${NS}:parameter.${LOG}_get_legal_entity_scope`]: COMPANY,
  }).toString()}`;
  const listUrl = (company: string, surface = RETURNS_LIST) =>
    `/?${new URLSearchParams({
      surface,
      [`${NS}:parameter.bookkeeping_draft_list_legal_entity_scope`]: company,
    }).toString()}`;
  /** One person at the button on the made-up record type. */
  const filing = (actor = 'manager') => {
    const http = engineHttp(base, headers(actor));
    return {
      open: async () => answered(await http.open(logPath, added.file!)),
      review: async (typed: Readonly<Record<string, string>>) =>
        answered(await http.review(logPath, added.file!, typed)),
      yes: async (review: Answered, stepKey?: string) =>
        answered(
          await http.post(logPath, {
            ...engineForm(review.html, 'review'),
            ...(stepKey && { stepKey }),
          }),
        ),
    };
  };
  /** One person at the button beside a return, on the list of returns. */
  const undoing = (company: string, returnId: string, actor = 'manager') => {
    const http = engineHttp(base, headers(actor));
    const path = listUrl(company);
    const undo = String(
      added.listPatches!.find(
        (one) => (one as { place?: string }).place === 'row',
      )!.actionId,
    );
    return {
      open: async () => answered(await http.open(path, undo, returnId)),
      review: async (day: string) =>
        answered(await http.review(path, undo, { day }, returnId)),
      yes: async (review: Answered, stepKey?: string) =>
        answered(
          await http.post(path, {
            ...engineForm(review.html, 'review'),
            ...(stepKey && { stepKey }),
          }),
        ),
    };
  };
  /** The live return of the latest days. */
  const lastReturn = async (company: string) =>
    (
      await pool.query<{ id: string }>(
        'SELECT return_id AS id FROM platform.tax_returns WHERE company_id = $1 AND undone_at IS NULL ORDER BY since DESC LIMIT 1',
        [company],
      )
    ).rows[0]!.id;
  /** An account for what is owed to a tax office. */
  const owedAccount = (company: string) =>
    w.account('2300', 'other_current_liability', company);
  /** What stands on each account of a company, debit less credit, in cents. */
  const books = async (company: string) =>
    Object.fromEntries(
      (
        await pool.query<{ code: string; net: string }>(
          `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
            WHERE l.company_id = $1 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) <> 0 ORDER BY 1`,
          [company],
        )
      ).rows.map(({ code, net }) => [code, net]),
    );
  const returns = async (company: string) =>
    (
      await pool.query<{ said: string }>(
        `SELECT concat_ws(' ', since, through, owed_minor, CASE WHEN undone_at IS NULL THEN 'filed' ELSE 'undone' END,
            (SELECT count(*) FROM platform.tax_return_entries m WHERE m.return_id = r.return_id AND m.late)) AS said
           FROM platform.tax_returns r WHERE company_id = $1 ORDER BY filed_at`,
        [company],
      )
    ).rows.map(({ said }) => said);
  const queryOf = (report: Json) =>
    String(report.reportId).replace(':report.custom_', ':query.custom_report_');
  return {
    ...w,
    form: queryOf(added.report!),
    forms: Object.fromEntries(
      Object.entries(added.offices!).map(([label, one]) => [
        label,
        queryOf(one),
      ]),
    ) as Readonly<Record<string, string>>,
    /** A code with tax A of place 1 and tax C (3 %) of place 2. */
    twoOffices: async (company: string) => {
      const receipt = randomUUID();
      await pool.query(
        `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
         VALUES ($1,$2,$3,$4,'putCode',repeat('c',64),'{}')`,
        [...w.scope, receipt, randomUUID()],
      );
      const part = (
        id: string,
        place: string,
        label: string,
        rate: string,
      ) => ({
        componentId: id,
        jurisdictionId: place,
        label,
        ratePercent: rate,
        recoverablePercent: '100',
      });
      await pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
        ...w.scope,
        JSON.stringify({
          code: 'TWO',
          label: 'TWO (invented)',
          active: true,
          version: {
            effectiveFrom: '2020-01-01',
            components: [
              part(TAX_A, 'place-1', 'Tax A', '10'),
              part('tax-c', 'place-2', 'Tax C', '3'),
            ],
          },
        }),
        receipt,
      ]);
      await pool.query(
        `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
           registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'place-2','NO-32','2020-01-01',$4)`,
        [...w.scope, company, receipt],
      );
      await w.choose(
        'tax_payable',
        'tax-c',
        await w.account('2120', 'tax_payable', company),
        company,
      );
    },
    added,
    get,
    base,
    listUrl,
    logPath,
    reportUrl,
    boxes,
    behind,
    filing,
    owedAccount,
    books,
    returns,
    undoing,
    lastReturn,
    headers,
    answered,
    cellsOf,
  };
}
export type TaxBoxesWorld = Awaited<ReturnType<typeof taxBoxesWorld>>;
