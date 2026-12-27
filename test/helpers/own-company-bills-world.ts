/**
 * INTERCO-BILL-1: two companies of one owner, a repair shop and a rental
 * company, with their books, their customers and suppliers, and the pages as a
 * person meets them. The trades are words of the tests only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  parsePinnedOperationCatalog,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  NS,
  today,
  withMonthlyBooks,
  type MonthlyBooksWorld,
  type Page,
} from './monthly-books-world.js';
import {
  BILL,
  CREDIT,
  INVOICE,
  ownBillsDesign,
} from './own-company-bills-design.js';

export { today } from './monthly-books-world.js';
export type { Page } from './monthly-books-world.js';
export * from './own-company-bills-design.js';

const id = (kind: string, local: string) => `${NS}:${kind}.${local}`;
export type OwnBillsWorld = Awaited<ReturnType<typeof ownWorld>>;

export const withOwnBills = (
  slug: string,
  run: (w: OwnBillsWorld) => Promise<void>,
) =>
  withMonthlyBooks(
    slug,
    ownBillsDesign().changes.map((c) => c.patch) as never,
    async (w) => run(await ownWorld(w)),
  );

async function ownWorld(w: MonthlyBooksWorld) {
  const { world, pool, app } = w;
  /** The shop is the company the world starts with. */
  const shop: string = COMPANY;
  const rental = randomUUID();
  const succeeded = async (local: string, input: object) => {
    const done = await world.invoke(local, input as never);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  const company = (recordId: string, name: string) =>
    succeeded('legal_entity_create', {
      recordId,
      relations: {},
      values: {
        // The app calls a company by its code.
        [id('field', 'legal_entity_code')]: name,
        [id('field', 'legal_entity_name')]: name,
        [id('field', 'legal_entity_is_default')]: false,
        [id('field', 'legal_entity_status')]: id(
          'option',
          'legal_entity_status_active',
        ),
      },
    });
  await company(rental, 'Quayside Rentals');
  await w.openBooks(rental);
  const master = w.table(id('entity', 'legal_entity'));
  const { rows: names } = await pool.query<{ name: string }>(
    `SELECT ${master.column(id('field', 'legal_entity_code'))} AS name FROM ${master.name} WHERE record_id=$1`,
    [shop],
  );
  const shopName = names[0]!.name;

  const revisionOf = async (local: string, recordId: string) => {
    const { rows } = await pool.query<{ revision: number }>(
      `SELECT revision::int AS revision FROM ${w.table(id('entity', local)).name} WHERE record_id=$1`,
      [recordId],
    );
    return rows[0]!.revision;
  };
  /** A paper with lines, as its own form makes it; issued when asked. */
  const paper = async (
    local: string,
    at: string,
    links: Readonly<Record<string, string>>,
    lines: readonly {
      readonly item: string;
      readonly amount: string;
      readonly of?: string;
    }[],
    { issue = true, currency = 'CAD', date = today() } = {},
  ) => {
    const recordId = randomUUID();
    const lineIds = lines.map(() => randomUUID());
    await succeeded(`${local}_create`, {
      recordId,
      legalEntityId: at,
      values: {
        [id('field', `${local}_name`)]: 'Typed here',
        [id('field', `${local}_currency`)]: currency,
        [id('field', `${local}_document_date`)]: date,
      },
      relations: Object.fromEntries(
        Object.entries(links).map(([k, v]) => [
          id('relation', `${local}_${k}`),
          v,
        ]),
      ),
    });
    for (const [n, line] of lines.entries())
      await succeeded(`${local}_lines_create`, {
        recordId: lineIds[n],
        legalEntityId: at,
        values: {
          [id('field', `${local}_lines_line_number`)]: String(n + 1),
          [id('field', `${local}_lines_item`)]: line.item,
          [id('field', `${local}_lines_amount`)]: line.amount,
        },
        relations: {
          [id('relation', `${local}_lines_parent`)]: recordId,
          ...(line.of && {
            [id('relation', `${local}_lines_invoice_line`)]: line.of,
          }),
        },
      });
    if (issue) await w.issue(local, recordId, undefined, at);
    return { recordId, lineIds };
  };
  /** One amount of money, issued from the bank and used on one paper. */
  const pays = async (
    local: string,
    party: Readonly<Record<string, string>>,
    at: string,
    amount: string,
    target: string,
  ) => {
    const recordId = randomUUID();
    await succeeded(`${local}_create`, {
      recordId,
      legalEntityId: at,
      values: {
        [id('field', `${local}_name`)]: 'Transfer',
        [id('field', `${local}_currency`)]: 'CAD',
        [id('field', `${local}_document_date`)]: today(),
        [id('field', `${local}_amount`)]: amount,
      },
      relations: Object.fromEntries(
        Object.entries(party).map(([k, v]) => [
          id('relation', `${local}_${k}`),
          v,
        ]),
      ),
    });
    await w.issue(
      local,
      recordId,
      local.includes('office') ? w.accounts.get(`${at} 1010`) : undefined,
      at,
    );
    await use(local, recordId, at, amount, target);
    return recordId;
  };
  /** Uses an issued payment or credit on one paper. */
  const use = (
    local: string,
    recordId: string,
    at: string,
    amount: string,
    target: string,
  ) =>
    app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      async (view) => {
        const operation = parsePinnedOperationCatalog(
          view.projections.operation.payload,
        ).find(
          (op) =>
            'openItem' in op &&
            op.openItem?.bindingVersion === 'openItem.apply/v1' &&
            op.openItem.source.entityId === id('entity', local),
        )!;
        const input = {
          recordId,
          expectedRevision: await revisionOf(local, recordId),
          arguments: {
            lines: [{ applicationId: randomUUID(), target, amount }],
          },
        };
        const done = await app.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: operation.operationId,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant:
              app.runtime.operationMediation.issueConfirmationGrant(
                view,
                operation.operationId,
                input,
              ),
          },
          app.runtime.operationMediation.issueInvocation(view, 'UI', at),
        );
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      },
    );
  /** A registration for sales tax, written past its own form. */
  const register = async (at: string) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role='replica'");
      await client.query(
        `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
           registration_number,effective_from,effective_to,receipt_id)
         VALUES ($1,$2,gen_random_uuid(),$3,'ca','RT-1',(now()-interval '90 days')::date,NULL,gen_random_uuid())`,
        [w.tenantId, w.environmentId, at],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    return () =>
      pool.query('DELETE FROM platform.tax_registrations WHERE company_id=$1', [
        at,
      ]);
  };
  const press = async (local: string, recordId: string, action: string) =>
    succeeded(`${local}_${action}`, {
      recordId,
      expectedRevision: await revisionOf(local, recordId),
      ...(action.startsWith('action') && { arguments: {} }),
    });

  /** A draft bill is removed after its lines, as its page has it. */
  const remove = async (bill: string) => {
    const line = w.table(id('entity', `${BILL}_lines`));
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id AS id FROM ${line.name} WHERE ${line.column(id('relation', `${BILL}_lines_parent`))}=$1 AND archived_at IS NULL`,
      [bill],
    );
    for (const one of rows) await press(`${BILL}_lines`, one.id, 'archive');
    await press(BILL, bill, 'archive');
  };
  /** The fields of the form that holds this step. */
  const formOf = (page: Page, step: string) => {
    const form = [
      ...page.html.matchAll(/<form method="post">[\s\S]*?<\/form>/gu),
    ]
      .map(([html]) => html)
      .find((html) => html.includes(`value="${step}"`));
    assert.ok(form, `no form “${step}”: ${page.text.slice(0, 900)}`);
    return Object.fromEntries(
      [...form.matchAll(/<input[^>]*>/gu)].map(([tag]) => {
        const of = (name: string) =>
          new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1] ?? '';
        return [of('name'), of('value')];
      }),
    );
  };
  const url = (local: string, recordId: string, at: string) =>
    w.recordUrl(local, recordId, {}, at);
  const invoicePage = (recordId: string, at = shop) =>
    w.visit(url(INVOICE, recordId, at));
  const review = (recordId: string, at = shop) =>
    w.visit(url(INVOICE, recordId, at), { ownBillStep: 'review' });
  const confirm = (recordId: string, read: Page, over = {}, at = shop) =>
    w.visit(url(INVOICE, recordId, at), { ...formOf(read, 'make'), ...over });
  const namesUrl = (at: string) =>
    w.listUrl(INVOICE, { ownCompanies: '1' }, at);
  /** Types the two names on “Our own companies” and confirms them. */
  const nameThem = async (at: string, customer: string, supplier: string) => {
    const read = await w.visit(namesUrl(at), {
      ownNamesStep: 'read',
      ownName_0: customer,
      ownName_1: supplier,
    });
    return { read, done: () => w.visit(namesUrl(at), formOf(read, 'name')) };
  };
  /** Every bill made in the rental company, with its lines. */
  const bills = async () => {
    const head = w.table(id('entity', BILL));
    const line = w.table(id('entity', `${BILL}_lines`));
    const f = (t: typeof head, local: string) =>
      `x.${t.column(id('field', `${BILL}_${local}`))}`;
    const { rows } = await pool.query<{
      id: string;
      name: string;
      date: string;
      supplier: string;
      state: string;
      gone: boolean;
      lines: string[];
    }>(
      `SELECT x.record_id AS id, ${f(head, 'name')} AS name, ${f(head, 'document_date')}::text AS date,
              x.${head.column(id('relation', `${BILL}_supplier`))} AS supplier, x.archived_at IS NOT NULL AS gone,
              split_part(x.${head.column(id('derived_state_field', `machine.${BILL}`))}, '${BILL}_', 2) AS state,
              (SELECT array_agg(${f(line, 'lines_item')} || ' ' || ${f(line, 'lines_amount')}::numeric(18,2) ORDER BY ${f(line, 'lines_line_number')})
                 FROM ${line.name} x WHERE x.${line.column(id('relation', `${BILL}_lines_parent`))} = h.id) AS lines
         FROM (SELECT record_id AS id FROM ${head.name}) h JOIN ${head.name} x ON x.record_id = h.id
        LEFT JOIN platform.intercompany_bills k ON k.bill_record_id = h.id
        WHERE x.legal_entity_id = $1 ORDER BY k.made_at, 2`,
      [rental],
    );
    return rows;
  };
  const manager = async () =>
    (
      await pool.query<{ p: string }>(
        `SELECT m.principal_id::text AS p FROM platform.current_policy_memberships m
           JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
          WHERE m.tenant_id=$1 AND r.role_key='local-demo-manager' LIMIT 1`,
        [w.tenantId],
      )
    ).rows[0]!.p;
  /** What this person sees while they work in one company only. */
  const worksOnlyIn = async (at: string, check: () => Promise<void>) => {
    const who = await manager();
    const set = (to: string | null) =>
      pool.query(
        'UPDATE platform.current_policy_memberships SET legal_entity_id=$2 WHERE principal_id=$1',
        [who, to],
      );
    assert.ok((await set(at)).rowCount);
    try {
      await check();
    } finally {
      await set(null);
    }
  };
  /** One right, taken from everybody meanwhile. */
  const without = async (permission: string, check: () => Promise<void>) => {
    const set = (to: string) =>
      pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=${to} WHERE permission_id=$1`,
        [permission],
      );
    assert.ok((await set('clock_timestamp()')).rowCount, permission);
    try {
      await check();
    } finally {
      await set('NULL');
    }
  };
  /** An invoice of the shop to the rental company: labour and parts, 314.00. */
  const invoiceTo = (
    customer: string,
    lines = [
      { item: 'Labour', amount: '200' },
      { item: 'Parts', amount: '114' },
    ],
    more: Parameters<typeof paper>[4] = {},
  ) => paper(INVOICE, shop, { customer }, lines, more);
  const creditOf = (
    customer: string,
    invoice: Awaited<ReturnType<typeof paper>>,
    amount: string,
  ) =>
    paper(CREDIT, shop, { customer, invoice: invoice.recordId }, [
      { item: 'Parts sent back', amount, of: invoice.lineIds[1]! },
    ]);
  return {
    ...w,
    shop,
    rental,
    shopName,
    rentalName: 'Quayside Rentals',
    id,
    url,
    paper,
    pays,
    use,
    press,
    remove,
    register,
    company,
    succeeded,
    formOf,
    invoicePage,
    billPage: (recordId: string) => w.visit(url(BILL, recordId, rental)),
    review,
    confirm,
    namesUrl,
    nameThem,
    bills,
    worksOnlyIn,
    without,
    invoiceTo,
    creditOf,
  };
}
