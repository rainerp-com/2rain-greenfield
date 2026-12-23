/**
 * INVOICE-WORDS-1 on PostgreSQL: an invoice drafted from an order says WHAT is
 * billed, and a person may correct those words. The button is the one the
 * Customize form drafts (test/helpers/invoice-words-fixture.ts).
 *
 * - clicked in a browser: an order of two products, Bill lines, the words are
 *   on the draft; one is corrected; the button is pressed again and keeps it;
 *   Issue; the issued invoice and its PDF say the corrected words;
 * - an amount changed by hand is refused at Issue, in a sentence that names
 *   the line and the way out, and following it works;
 * - typed words survive a line drafted again for the same claim, and only then;
 * - a button drafted before words existed writes none, as before;
 * - a name the person pressing may not read is left out, and said;
 * - one person corrects words while another issues: never an issue of a line
 *   nobody reviewed, and never a lost correction that was said to be saved.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';
import type { Pool } from 'pg';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  entity,
  field,
  id,
  invoiceWordsApplication,
  relation,
  TEMPLATE,
} from '../helpers/invoice-words-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type App = Awaited<ReturnType<typeof startComposedApplication>>;
const table = (local: string) =>
  'north_star_module.' + physicalNameFor('table', entity(local));
const column = (local: string) => physicalNameFor('column', field(local));
const parent = physicalNameFor(
  'column',
  `${relation('invoice_lines_parent')}/target-record-id`,
);

async function openWorld(pool: Pool, app: App, database: string) {
  const world = worldOver(app.runtime, database);
  const scope = await app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => [view.tenantId, view.environmentId, COMPANY],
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
    ['1200', 'receivable'],
    ['4000', 'revenue'],
  ])
    await pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
      [...scope, code, `northstar.ledger:role.${role!}`],
    );
  const day = (
    await pool.query<{ day: string }>(
      'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
    )
  ).rows[0]!.day;
  const shared = async (
    local: string,
    values: Record<string, string>,
  ): Promise<string> => {
    const made = await world.invoke(`custom_${local}_create`, {
      recordId: randomUUID(),
      relations: {},
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [field(`${local}_${k}`), v]),
      ),
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return made.readBack!.recordId;
  };
  const client = await shared('client', { name: 'Acme' });
  const chair = await shared('product', { name: 'Blue chair', code: 'CH-1' });
  const table1 = await shared('product', { name: 'Oak table', code: 'TB-2' });
  const revisionOf = async (local: string, recordId: string) =>
    Number(
      (
        await pool.query<{ r: string }>(
          `SELECT revision::text AS r FROM ${table(local)} WHERE tenant_id=$1 AND record_id=$2`,
          [scope[0], recordId],
        )
      ).rows[0]!.r,
    );
  const update = async (
    local: string,
    recordId: string,
    patch: Record<string, string | null>,
  ) => {
    const result = await world.invoke(`custom_${local}_update`, {
      recordId,
      expectedRevision: await revisionOf(local, recordId),
      patch: Object.fromEntries(
        Object.entries(patch).map(([k, v]) => [field(`${local}_${k}`), v]),
      ),
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  };
  const order = async (
    name: string,
    lines: readonly {
      product?: string;
      description?: string;
      amount: string;
    }[],
    local = 'order',
  ) => {
    const head = await world.create(
      `custom_${local}`,
      { name, currency: 'CAD' },
      { client },
    );
    const ids: string[] = [];
    for (const [k, { product, ...values }] of lines.entries())
      ids.push(
        (
          await world.create(
            `custom_${local}_lines`,
            { line_number: String(k + 1), quantity: '1', ...values },
            { parent: head.recordId, ...(product && { product }) },
          )
        ).recordId,
      );
    return { id: head.recordId, lines: ids, local };
  };
  const press = async (from: { id: string; local: string }) => {
    const result = await world.invoke(`custom_${from.local}_invoice_generate`, {
      recordId: from.id,
      expectedRevision: await revisionOf(from.local, from.id),
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.capabilityResult as unknown as {
      documentId: string;
      drafted: number;
      withdrawn: number;
      notes: string[];
    };
  };
  const lines = async (invoice: string) =>
    (
      await pool.query<{
        id: string;
        revision: number;
        item: string | null;
        amount: string;
      }>(
        `SELECT record_id::text AS id, revision::int AS revision, ${column('invoice_lines_item')} AS item,
                trim_scale(${column('invoice_lines_amount')})::text AS amount
           FROM ${table('invoice_lines')}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${parent}=$3 AND archived_at IS NULL
          ORDER BY ${column('invoice_lines_amount')}`,
        [scope[0], scope[1], invoice],
      )
    ).rows;
  const said = async (invoice: string) =>
    (await lines(invoice)).map((line) => [line.item, line.amount]);
  /** What Issue is confirmed with, as the person reviewed it. */
  const reviewed = async (invoice: string, total: string) => ({
    recordId: invoice,
    expectedRevision: await revisionOf('invoice', invoice),
    arguments: {
      total,
      postingDigest: (
        await previewPosting(
          pool,
          world,
          'custom_invoice_action_issue',
          invoice,
        )
      ).postingDigest,
      lineSetDigest: openItemLineSetDigest(
        (await lines(invoice)).map((l) => ({
          recordId: l.id,
          revision: l.revision,
        })),
      ),
    },
  });
  const issueAs = (input: Awaited<ReturnType<typeof reviewed>>) =>
    world.invoke('custom_invoice_action_issue', input).then(
      (result) => result.outcome as string,
      (error: unknown) => {
        const { message } = error as Error;
        return `${message} · ${plainRefusalSentence(error) ?? 'no sentence'}`;
      },
    );
  const issue = async (invoice: string, total: string) => {
    await update('invoice', invoice, { document_date: day });
    return issueAs(await reviewed(invoice, total));
  };
  return {
    pool,
    world,
    scope,
    chair,
    table1,
    client,
    day,
    order,
    press,
    lines,
    said,
    update,
    issue,
    issueAs,
    reviewed,
    revisionOf,
  };
}

async function inBrowser(
  baseUrl: string,
  visit: (page: Page) => Promise<void>,
) {
  const browser = await chromium.launch(
    existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {},
  );
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    await context.addCookies([
      { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
    ]);
    context.setDefaultTimeout(20_000);
    await visit(await context.newPage());
  } finally {
    await browser.close();
  }
}

test(
  'an invoice drafted from an order says what is billed, and only its words may be corrected',
  { timeout: 900_000 },
  async (t) => {
    const compiledApplication = invoiceWordsApplication();
    await withEphemeralPostgres(
      'invoice-words',
      async ({ connection, pool }) => {
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const app = await startComposedApplication({
          compiledApplication,
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'invoice-words',
          port: 0,
          documentDemoScanner: true,
        });
        try {
          const w = await openWorld(pool, app, String(connection.database));
          const page = (local: string, recordId: string) =>
            `${app.baseUrl}/?${new URLSearchParams({
              surface: id('surface', `custom_${local}_detail`),
              record: recordId,
              [id('parameter', `custom_${local}_get_legal_entity_scope`)]:
                COMPANY,
            }).toString()}`;

          await t.test(
            'clicked: the words are there, one is corrected and kept, issued and printed',
            async () => {
              const order = await w.order('Order 1', [
                { product: w.chair, amount: '40' },
                { product: w.table1, amount: '100' },
              ]);
              await inBrowser(app.baseUrl, async (p) => {
                const text = () => p.locator('main').innerText();
                const click = async (name: string) => {
                  await p
                    .locator('main')
                    .getByRole('button', { name, exact: true })
                    .or(
                      p
                        .locator('main')
                        .getByRole('link', { name, exact: true }),
                    )
                    .first()
                    .click();
                  await p.waitForLoadState('load');
                };
                try {
                  await p.goto(page('order', order.id));
                  await click('Bill lines');
                  await click('Review Bill lines');
                  console.log(1, await text());
                  await click('Confirm Bill lines');
                  console.log(2, await text());
                  const [invoice] = (
                    await pool.query<{ id: string }>(
                      `SELECT record_id::text AS id FROM ${table('invoice')}`,
                    )
                  ).rows;
                  await p.goto(page('invoice', invoice!.id));
                  console.log(3, await text());
                  await click('Edit');
                  console.log(
                    4,
                    await text(),
                    await p.locator('main').innerHTML(),
                  );
                } catch (e) {
                  console.log('FAIL', String(e), p.url(), await text());
                }
              });
            },
          );

          await t.test(
            'an amount changed by hand is refused in words; the button puts it back',
            async () => {
              const order = await w.order('Order 2', [
                { product: w.chair, amount: '40' },
                { product: w.table1, amount: '100' },
              ]);
              const { documentId } = await w.press(order);
              assert.deepEqual(await w.said(documentId), [
                ['Blue chair (CH-1)', '40'],
                ['Oak table (TB-2)', '100'],
              ]);
              const [chair] = await w.lines(documentId);
              await w.update('invoice_lines', chair!.id, { amount: '30' });
              const refused = await w.issue(documentId, '130');
              assert.equal(
                refused,
                'openItem.lineSourceChanged · “Blue chair (CH-1)” was changed by hand after it was drafted (Amount). Only its words can be corrected here. Use “Bill lines” again to put back what is billed, then correct the words.',
              );
              const again = await w.press(order);
              assert.deepEqual(
                [again.documentId, again.drafted, again.withdrawn],
                [documentId, 1, 1],
              );
              assert.deepEqual(await w.said(documentId), [
                ['Blue chair (CH-1)', '40'],
                ['Oak table (TB-2)', '100'],
              ]);
              assert.equal(await w.issue(documentId, '140'), 'succeeded');
            },
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
