/**
 * BILL-AT-CAP-1: the invoices of the hires in rate-hires.ts, dated, issued and
 * voided as their own page does it, and the one price rule's price published
 * before the hires of the test's clock begin.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { COMPANY } from '../agent/agent-world.js';
import { previewPosting } from './billing-drafts-world.js';
import type { Hires } from './rate-hires.js';

const NS = 'northstar.app:';
export const HIRE_INVOICE = 'custom_hire_invoice';
const CREDIT = 'custom_hire_credit';

/** Prices are published at the wall clock; these hires begin before it. */
export async function publishedEarlier(
  { pool }: Pick<Hires, 'pool'>,
  day = '2026-01-02',
) {
  const client = await pool.connect();
  try {
    await client.query('SET session_replication_role = replica');
    await client.query(
      'UPDATE platform.billing_rate_tables SET published_at=$1::date',
      [day],
    );
    await client.query('RESET session_replication_role');
  } finally {
    client.release();
  }
}

export async function hireInvoices({
  app,
  pool,
  world,
}: Pick<Hires, 'app' | 'pool' | 'world'>) {
  const scope = await app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) => Promise.resolve([view.tenantId, view.environmentId, COMPANY]),
  );
  await pool.query(
    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
    scope,
  );
  await pool.query(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
    scope,
  );
  for (const [code, role] of [
    ['1100', 'receivable'],
    ['4000', 'revenue'],
    ['1050', 'undeposited_funds'],
  ])
    await pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
      [...scope, code, 'northstar.ledger:role.' + role],
    );
  const revision = async (local: string, recordId: string) =>
    (await world.read(local, recordId)).revision;
  const invoke = async (operation: string, input: Record<string, unknown>) => {
    const result = await world.invoke(operation, input as never);
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  };
  const date = async (invoice: string, day: string) =>
    invoke(HIRE_INVOICE + '_update', {
      recordId: invoice,
      expectedRevision: await revision(HIRE_INVOICE, invoice),
      patch: { [`${NS}field.${HIRE_INVOICE}_document_date`]: day },
    });
  return {
    scope,
    invoke,
    revision,
    date,
    /** An invoice with all its lines, dated and issued. */
    issueAll: async (
      invoice: string,
      lines: readonly string[],
      /** Null keeps the date it has. */
      day: string | null,
      total: string,
      type = HIRE_INVOICE,
    ) => {
      if (day) await date(invoice, day);
      const operation = type + '_action_issue';
      const { postingDigest } = await previewPosting(
        pool,
        world,
        operation,
        invoice,
      );
      await invoke(operation, {
        recordId: invoice,
        expectedRevision: await revision(type, invoice),
        arguments: {
          total,
          postingDigest,
          ...(lines.length && {
            lineSetDigest: openItemLineSetDigest(
              await Promise.all(
                lines.map(async (recordId) => ({
                  recordId,
                  revision: await revision(type + '_lines', recordId),
                })),
              ),
            ),
          }),
        },
      });
    },
    /** One invoice with one line, dated and issued. */
    issue: async (
      { invoice, line }: { readonly invoice: string; readonly line: string },
      day: string,
      total: string,
    ) => {
      await date(invoice, day);
      const operation = HIRE_INVOICE + '_action_issue';
      const { postingDigest } = await previewPosting(
        pool,
        world,
        operation,
        invoice,
      );
      await invoke(operation, {
        recordId: invoice,
        expectedRevision: await revision(HIRE_INVOICE, invoice),
        arguments: {
          total,
          postingDigest,
          lineSetDigest: openItemLineSetDigest([
            {
              recordId: line,
              revision: await revision(HIRE_INVOICE + '_lines', line),
            },
          ]),
        },
      });
    },
    /** A credit note that takes `amount` of one invoice line back. */
    credit: async (
      party: string,
      billed: { readonly invoice: string; readonly line: string },
      amount: string,
      day: string,
    ) => {
      const id = randomUUID();
      const line = randomUUID();
      const field = (name: string) => `${NS}field.${CREDIT}_${name}`;
      await invoke(CREDIT + '_create', {
        recordId: id,
        legalEntityId: COMPANY,
        values: {
          [field('name')]: 'Too much',
          [field('currency')]: 'CAD',
          [field('document_date')]: day,
        },
        relations: {
          [`${NS}relation.${CREDIT}_customer`]: party,
          [`${NS}relation.${CREDIT}_invoice`]: billed.invoice,
        },
      });
      await invoke(CREDIT + '_lines_create', {
        recordId: line,
        legalEntityId: COMPANY,
        values: {
          [field('lines_amount')]: amount,
          [field('lines_line_number')]: '1',
        },
        relations: {
          [`${NS}relation.${CREDIT}_lines_parent`]: id,
          [`${NS}relation.${CREDIT}_lines_invoice_line`]: billed.line,
        },
      });
      const issue = async () => {
        const operation = CREDIT + '_action_issue';
        const { postingDigest } = await previewPosting(
          pool,
          world,
          operation,
          id,
        );
        await invoke(operation, {
          recordId: id,
          expectedRevision: await revision(CREDIT, id),
          arguments: {
            total: amount,
            postingDigest,
            lineSetDigest: openItemLineSetDigest([
              {
                recordId: line,
                revision: await revision(CREDIT + '_lines', line),
              },
            ]),
          },
        });
      };
      return { id, issue };
    },
    voidInvoice: async (invoice: string) =>
      invoke(HIRE_INVOICE + '_action_void', {
        recordId: invoice,
        expectedRevision: await revision(HIRE_INVOICE, invoice),
        arguments: {},
      }),
  };
}

/** What `ask` answers while nobody may read the invoices, then while nobody may
 * read their lines: either right alone keeps their amounts back. */
export async function withoutInvoices<T>(
  { pool }: Pick<Hires, 'pool'>,
  ask: () => Promise<T>,
  invoice = 'custom_hire_invoice',
): Promise<readonly [T, T]> {
  const without = async (permission: string) => {
    const change = async (to: string) =>
      (
        await pool.query(
          `UPDATE platform.current_policy_permission_grants SET revoked_at=${to} WHERE permission_id=$1`,
          [`northstar.app:permission.${permission}`],
        )
      ).rowCount;
    if (!(await change('transaction_timestamp()')))
      throw new Error(`No right was taken away: ${permission}`);
    try {
      return await ask();
    } finally {
      await change('NULL');
    }
  };
  return [
    await without(`${invoice}_read`),
    await without(`${invoice}_lines_read`),
  ];
}
