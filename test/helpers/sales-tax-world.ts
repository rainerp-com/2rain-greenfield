/**
 * SALES-TAX-T3A: tax on the invoices and credits of the hires in rate-hires.ts.
 * Every rate, name and number is invented: tax A 10 %, tax B 4 %. Codes are
 * entered through the catalog's own function, as an installer's fixture does;
 * the page for them is SALES-TAX-T2's. Hires are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { previewPosting } from './billing-drafts-world.js';
import { storedLinks } from './credit-ahead-world.js';
import { documentPdfText } from './document-pdf-text.js';
import type { hireInvoices } from './hire-invoices.js';
import { controls, words, type Hires } from './rate-hires.js';

const NS = 'northstar.app:';
export const INVOICE = 'custom_hire_invoice';
export const CREDIT = 'custom_hire_credit';
export const TAX_A = 'tax-a';
export const TAX_B = 'tax-b';
/** Both types in one change, as the ready form and the assistant draft it. */
export const TAX_ON: readonly CustomizationPatch[] = [INVOICE, CREDIT].map(
  (local) => ({
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: `${NS}entity.${local}`,
  }),
);
type Rates = Readonly<Record<string, string>>;
type Books = Awaited<ReturnType<typeof hireInvoices>>;

/** The paper of an invoice or a credit, with its lines and figures. */
export const paper = (local: string, label: string): CustomizationPatch =>
  ({
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId: `${NS}document_template.${local}_paper`,
    revisionId: `${NS}revision.${local}_paper_1`,
    previousRevisionId: null,
    entityId: `${NS}entity.${local}`,
    label,
    documentKind: 'invoice',
    headerQueryId: `${NS}query.${local}_get`,
    identityFieldId: `${NS}field.${local}_name`,
    currencyFieldId: `${NS}field.${local}_currency`,
    format: {
      locale: 'en-CA',
      timeZone: 'America/Edmonton',
      currency: 'CAD',
      dateStyle: 'medium',
      numberGrouping: true,
      pageSize: 'LETTER',
    },
    layout: [
      { kind: 'heading', text: label },
      {
        kind: 'table',
        label: 'Lines',
        queryId: `${NS}query.${local}_lines_list`,
        parentRelationId: `${NS}relation.${local}_lines_parent`,
        currencyFieldId: null,
        columns: [
          { fieldId: `${NS}field.${local}_lines_amount`, label: 'Amount' },
        ],
      },
      {
        kind: 'field',
        label: 'Total',
        fieldId: `${NS}field.${local}_total`,
      },
    ],
    pageNumbers: false,
  }) as unknown as CustomizationPatch;

/** The invented codes, the tax number and the account of each tax. */
export async function taxCatalog(
  pool: Hires['pool'],
  [tenant, environment, company]: readonly [string, string, string],
  /** Free account numbers, where a chart holds these two already. */
  numbers: readonly [string, string] = ['2100', '2110'],
) {
  const receipt = async (action: string) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
       VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
      [tenant, environment, id, randomUUID(), action],
    );
    return id;
  };
  await pool.query(
    "INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-1','Place 1')",
    [tenant, environment],
  );
  /** One version of a code: its taxes by ID, each with its rate, from a day. */
  const code = async (name: string, rates: Rates, from = '2020-01-01') =>
    pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
      tenant,
      environment,
      JSON.stringify({
        code: name,
        label: `${name} (invented)`,
        active: true,
        version: {
          effectiveFrom: from,
          components: Object.entries(rates).map(([id, ratePercent]) => ({
            componentId: id,
            jurisdictionId: 'place-1',
            label: id === TAX_A ? 'Tax A' : 'Tax B',
            ratePercent,
            recoverablePercent: '0',
          })),
        },
      }),
      await receipt('putCode'),
    ]);
  await code('BOTH', { [TAX_A]: '10', [TAX_B]: '4' });
  await code('ONLY-A', { [TAX_A]: '10' });
  await code('NONE', {});
  await pool.query(
    `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
       registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'place-1','NO-31','2020-01-01',$4)`,
    [tenant, environment, company, await receipt('putRegistration')],
  );
  const account = async (number: string, tax: string) => {
    const {
      rows: [row],
    } = await pool.query<{ id: string }>(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       VALUES ($1,$2,$3,gen_random_uuid(),$4,'northstar.ledger:role.tax_payable',true,$4) RETURNING account_id AS id`,
      [tenant, environment, company, number],
    );
    await pool.query(
      `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,account_id)
       VALUES ($1,$2,$3,'northstar.ledger:role.tax_payable',$4,$5)
       ON CONFLICT (tenant_id,environment_id,company_id,role_id,qualifier,currency_code) DO UPDATE SET account_id=EXCLUDED.account_id`,
      [tenant, environment, company, tax, row!.id],
    );
  };
  await account(numbers[0], TAX_A);
  await account(numbers[1], TAX_B);
  return { code, account };
}

export async function salesTax(hires: Hires, books: Books) {
  const { app, pool, world } = hires;
  const scope = books.scope as [string, string, string];
  const [tenant, environment, company] = scope;
  const { code, account } = await taxCatalog(pool, scope);

  const field = (type: string, name: string) => `${NS}field.${type}_${name}`;
  /** A line somebody types; `code` null leaves its tax code blank. */
  const line = async (
    type: string,
    header: string,
    n: number,
    {
      amount,
      code: taxCode,
      item,
      takes,
      id: recordId = randomUUID(),
    }: {
      readonly amount: string;
      readonly code?: string | null;
      readonly item?: string;
      readonly takes?: string;
      readonly id?: string;
    },
  ) => {
    await books.invoke(type + '_lines_create', {
      recordId,
      legalEntityId: COMPANY,
      values: {
        [field(type, 'lines_amount')]: amount,
        [field(type, 'lines_line_number')]: String(n),
        ...(item && { [field(type, 'lines_item')]: item }),
        ...(taxCode && { [field(type, 'lines_tax_code')]: taxCode }),
      },
      relations: {
        [`${NS}relation.${type}_lines_parent`]: header,
        ...(takes && { [`${NS}relation.${type}_lines_invoice_line`]: takes }),
      },
    });
    return recordId;
  };
  const header = async (
    type: string,
    party: string,
    day: string,
    invoice?: string,
    currency = 'CAD',
  ) => {
    const recordId = randomUUID();
    await books.invoke(type + '_create', {
      recordId,
      legalEntityId: COMPANY,
      values: {
        [field(type, 'name')]: 'By hand',
        [field(type, 'currency')]: currency,
        [field(type, 'document_date')]: day,
      },
      relations: {
        [`${NS}relation.${type}_customer`]: party,
        ...(invoice && { [`${NS}relation.${type}_invoice`]: invoice }),
      },
    });
    return recordId;
  };
  type Typed = Omit<Parameters<typeof line>[3], 'takes'>;
  const byHand = async (
    party: string,
    day: string,
    typed: readonly Typed[],
    currency?: string,
  ) => {
    const invoice = await header(INVOICE, party, day, undefined, currency);
    const lines: string[] = [];
    for (const [k, one] of typed.entries())
      lines.push(await line(INVOICE, invoice, k + 1, one));
    return { invoice, lines, party };
  };
  const creditOf = async (
    on: { readonly invoice: string; readonly party: string },
    day: string,
    taken: readonly (readonly [line: string, amount: string])[],
    currency?: string,
  ) => {
    const credit = await header(CREDIT, on.party, day, on.invoice, currency);
    for (const [k, [takes, amount]] of taken.entries())
      await line(CREDIT, credit, k + 1, { amount, takes });
    return credit;
  };
  const stored = async (type: string, recordId: string) =>
    (await world.read(type, recordId)).values;
  const figure = async (type: string, recordId: string) => {
    const values = await stored(type, recordId);
    return ['subtotal', 'tax', 'total', 'balance'].map((name) => {
      const value = values[field(type, name)];
      return typeof value === 'string' ? Number(value).toFixed(2) : null;
    });
  };
  const preview = (type: string, recordId: string) =>
    previewPosting(pool, world, type + '_action_issue', recordId);
  /** Issue as the page confirms it, with what the plan's own legs come to. */
  const issue = async (
    type: string,
    recordId: string,
    lineIds: readonly string[],
  ) => {
    const plan = await preview(type, recordId);
    const cents = plan.legs
      .filter((leg) => leg.side === 'D')
      .reduce((sum, leg) => sum + Number(leg.amount), 0);
    await books.invoke(type + '_action_issue', {
      recordId,
      expectedRevision: await books.revision(type, recordId),
      arguments: {
        total: (cents / 100).toFixed(2),
        postingDigest: plan.postingDigest,
        lineSetDigest: openItemLineSetDigest(
          await Promise.all(
            lineIds.map(async (id) => ({
              recordId: id,
              revision: await books.revision(type + '_lines', id),
            })),
          ),
        ),
      },
    });
  };
  /** Types a code on lines a button drafted without one. */
  const typeCode = async (lineIds: readonly string[], taxCode: string) => {
    for (const recordId of lineIds)
      await books.invoke(`${INVOICE}_lines_update`, {
        recordId,
        expectedRevision: await books.revision(`${INVOICE}_lines`, recordId),
        patch: { [field(INVOICE, 'lines_tax_code')]: taxCode },
      });
  };
  /** The live lines a button put on an invoice. */
  const generatedOn = async (recordId: string) => {
    const {
      rows: [at],
    } = await pool.query<{ ids: string[] }>(
      `SELECT array(SELECT line_id::text FROM platform.open_item_supplied_lines WHERE item_id=$1 AND released_at IS NULL) AS ids`,
      [recordId],
    );
    return at!.ids;
  };
  /** The entries of one record: [account, side, cents], each entry sorted. */
  const entries = async (recordId: string) =>
    (
      await pool.query<{ reason: string; legs: string[] }>(
        `SELECT x.reason_code AS reason, array_agg(a.account_code||' '||l.side||' '||l.amount ORDER BY a.account_code) AS legs
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.account_id)=(l.tenant_id,l.environment_id,l.account_id)
          WHERE x.record_id=$1 GROUP BY x.entry_id, x.entry_number, x.reason_code ORDER BY x.entry_number`,
        [recordId],
      )
    ).rows.map(({ reason, legs }) => [reason, ...legs]);
  /** Every account's balance, debits above zero. */
  const balances = async () =>
    Object.fromEntries(
      (
        await pool.query<{ code: string; net: string }>(
          `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.account_id)=(l.tenant_id,l.environment_id,l.account_id)
            WHERE (l.tenant_id,l.environment_id)=($1,$2) GROUP BY 1 ORDER BY 1`,
          [tenant, environment],
        )
      ).rows.map(({ code: number, net }) => [number, Number(net)]),
    ) as Readonly<Record<string, number>>;
  const headers = { cookie: 'northstar-demo-actor=manager' };
  const pageUrl = (type: string, recordId: string) => {
    const url = new URL('/', app.baseUrl);
    url.searchParams.set('surface', `${NS}surface.${type}_detail`);
    url.searchParams.set('record', recordId);
    url.searchParams.set(
      `${NS}parameter.${type}_get_legal_entity_scope`,
      COMPANY,
    );
    return url;
  };
  const page = async (type: string, recordId: string) =>
    (await fetch(pageUrl(type, recordId), { headers })).text();
  const post = async (
    type: string,
    recordId: string,
    form: Record<string, string>,
  ) => {
    const url = pageUrl(type, recordId);
    const answer = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      headers: { ...headers, origin: url.origin },
      body: new URLSearchParams(form),
    });
    return { status: answer.status, html: await answer.text() };
  };
  /** Issue pressed on the document's own page: what a person reads. */
  const press = async (type: string, recordId: string) => {
    const { html } = await post(type, recordId, {
      recordId,
      operationId: `${NS}operation.${type}_action_issue`,
      idempotencyKey: randomUUID(),
    });
    const confirm = async () => {
      const form = controls(html, 'confirmationGrant');
      return post(type, recordId, form);
    };
    return { said: words(html), html, confirm };
  };
  const voided = async (type: string, recordId: string) =>
    books.invoke(type + '_action_void', {
      recordId,
      expectedRevision: await books.revision(type, recordId),
      arguments: {},
    });
  /** A credit used on its invoice: taken off it, then voided. */
  const voidCredit = async (credit: string) => {
    const uses = await storedLinks(
      pool,
      `${NS}relation.custom_use_hire_credit_credit`,
      null,
    );
    const applicationIds = [...uses].flatMap(([id, to]) =>
      to === credit ? [id] : [],
    );
    if (applicationIds.length)
      await books.invoke('custom_use_hire_credit_archive', {
        recordId: credit,
        expectedRevision: await books.revision(CREDIT, credit),
        arguments: { applicationIds },
      });
    await voided(CREDIT, credit);
  };
  /** The paper as a person opens it, as text. */
  const printed = async (type: string, recordId: string) => {
    const shown = await page(type, recordId);
    const href = /(?:href|formaction)="([^"]*template-preview[^"]*)"/u
      .exec(shown)?.[1]
      ?.replaceAll('&amp;', '&');
    assert.ok(href, 'no paper on the page: ' + words(shown).slice(0, 1500));
    const answer = await fetch(new URL(href, app.baseUrl), { headers });
    const bytes = Buffer.from(await answer.arrayBuffer());
    assert.equal(answer.status, 200, bytes.toString('utf8').slice(0, 500));
    return documentPdfText(bytes);
  };
  return {
    code,
    account,
    byHand,
    creditOf,
    line,
    stored,
    figure,
    preview,
    issue,
    typeCode,
    generatedOn,
    entries,
    balances,
    page,
    post,
    press,
    voided,
    voidCredit,
    printed,
    scope: { tenant, environment, company },
  };
}
export type SalesTax = Awaited<ReturnType<typeof salesTax>>;

/** A code typed on every drafted line, the invoice dated and issued. */
export const issueTaxed = async (
  tax: SalesTax,
  date: (invoice: string, day: string) => Promise<void>,
  lines: readonly { readonly invoice: string; readonly line: string }[],
  day: string,
) => {
  const { invoice } = lines[0]!;
  await tax.typeCode(
    lines.map(({ line }) => line),
    'BOTH',
  );
  await date(invoice, day);
  await (await tax.press(INVOICE, invoice)).confirm();
  return tax.figure(INVOICE, invoice);
};

/**
 * Two writers of one company at once. The journal's counter is held until both
 * wait, `first` before `second`, so each has the locks it takes before posting.
 * How each ended, and how many deadlocks the database counted (40P01).
 */
export async function atOnce(
  pool: Hires['pool'],
  scope: readonly [string, string, string],
  first: () => Promise<unknown>,
  second: () => Promise<unknown>,
): Promise<readonly [first: string, second: string, deadlocks: number]> {
  const deadlocks = async () =>
    Number(
      (
        await pool.query<{ count: string }>(
          'SELECT deadlocks::text AS count FROM pg_stat_database WHERE datname=current_database()',
        )
      ).rows[0]!.count,
    );
  const waiting = async (count: number) => {
    for (let turn = 0; turn < 600; turn += 1) {
      const { rows } = await pool.query<{ n: number }>(
        "SELECT count(*)::integer AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'",
      );
      if (rows[0]!.n >= count) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.fail(`${String(count)} writers never waited`);
  };
  const ended = (work: () => Promise<unknown>) =>
    work().then(
      () => 'done',
      (error: unknown) => (error as Error).message,
    );
  const before = await deadlocks();
  const holder = await pool.connect();
  const both: Promise<string>[] = [];
  try {
    await holder.query('BEGIN');
    await holder.query(
      'SELECT FROM platform.ledger_entry_counters WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) FOR UPDATE',
      [...scope],
    );
    both.push(ended(first));
    await waiting(1);
    both.push(ended(second));
    await waiting(2);
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
  }
  const [one, two] = await Promise.all(both);
  // A session reports its deadlock when it is idle again.
  await new Promise((resolve) => setTimeout(resolve, 1_500));
  return [one!, two!, (await deadlocks()) - before];
}
