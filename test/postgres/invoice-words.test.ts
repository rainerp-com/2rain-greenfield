// postgres-suite: postgres-511 (estimate 220 s)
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
 * - typed words survive a line drafted again while the button would still say
 *   the same, and never stay beside other goods; a dropped text is quoted;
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
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { draftButtonWords } from '../../packages/customization/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { ownerClicks } from '../helpers/owner-clicks.js';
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

// Words and names are compared with what a page shows, so no value is read
// from a request.
type App = Awaited<ReturnType<typeof startComposedApplication>>;
const table = (local: string) =>
  'north_star_module.' + physicalNameFor('table', entity(local));
const column = (local: string) => physicalNameFor('column', field(local));
const parent = physicalNameFor(
  'column',
  `${relation('invoice_lines_parent')}/target-record-id`,
);

const notKept = (...words: string[]) =>
  `Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: ${words.map((x) => `“${x}”`).join(', ')}. Read the new words, and type yours again if they still fit.`;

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
    patch: Record<string, string | boolean | null>,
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
      quantity?: string;
      serial?: string;
      wanted_on?: string;
      colour?: string;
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
  const nameOf = async (invoice: string) =>
    (
      await pool.query<{ name: string | null }>(
        `SELECT ${column('invoice_name')} AS name FROM ${table('invoice')} WHERE tenant_id=$1 AND record_id=$2`,
        [scope[0], invoice],
      )
    ).rows[0]!.name;
  /** Take these rights from everybody; the answer gives them back. */
  const withhold = async (...permissions: string[]) => {
    const { rows } = await pool.query<{ role: string; permission: string }>(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
        WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=ANY($3) AND revoked_at IS NULL
        RETURNING role_id::text AS role, permission_id AS permission`,
      [scope[0], scope[1], permissions],
    );
    assert.deepEqual(
      [...new Set(rows.map((row) => row.permission))].sort(),
      [...permissions].sort(),
    );
    return async () => {
      await pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
          WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=ANY($3) AND role_id::text=ANY($4)`,
        [scope[0], scope[1], permissions, rows.map((row) => row.role)],
      );
    };
  };
  return {
    world,
    scope,
    nameOf,
    withhold,
    shared,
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
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await startComposedApplication({
          compiledApplication,
          databaseUrl,
          tenantSlug: 'invoice-words',
          port: 0,
          documentDemoScanner: true,
        });
        try {
          const w = await openWorld(pool, app, String(connection.database));
          const list = (local: string) =>
            `${app.baseUrl}/?surface=${encodeURIComponent(id('surface', `custom_${local}_list`))}`;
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
                const o = ownerClicks(p, app.baseUrl);
                const bill = async () => {
                  await p.goto(page('order', order.id));
                  await o.press('Bill lines');
                  await o.press('Review Bill lines');
                };
                await p.goto(page('order', order.id));
                await o.watch();
                await bill();
                await o.press('Confirm Bill lines');
                assert.match(await o.text(), /Bill lines: done/u);
                // The list calls the draft by its customer, amount and day.
                await p.goto(list('invoice'));
                const name = `Acme · CAD 140.00 on ${w.day}`;
                await o.open(name);
                // The name stands in the field that names an invoice only.
                assert.equal(
                  (
                    await pool.query<{ po: string | null }>(
                      `SELECT ${column('invoice_customer_po')} AS po FROM ${table('invoice')} WHERE record_id=$1`,
                      [o.record()],
                    )
                  ).rows[0]!.po,
                  null,
                );
                const shown = (await o.table('Lines')).rows;
                assert.deepEqual([...shown].sort(), [
                  ['—', 'Blue chair (CH-1)', '40.00 CAD', '—', '—'],
                  ['—', 'Oak table (TB-2)', '100.00 CAD', '—', '—'],
                ]);
                const chair = shown.findIndex((row) => /chair/u.test(row[1]!));
                const invoice = o.record();
                await o.press('Edit');
                await o.fill(
                  `Line ${String(chair + 1)} item`,
                  'Blue chair, delivered to the hall',
                );
                await o.fill('Document date', w.day);
                await o.press('Save draft');
                // The button again: nothing new, and the typed words stay.
                await bill();
                await o.press('Confirm Bill lines');
                assert.match(
                  await o.text(),
                  /Nothing new to bill on Order 1\./u,
                );
                await p.goto(page('invoice', invoice));
                await o.press('Issue');
                await o.press('Confirm Issue');
                assert.match(await o.text(), /IN-?000001/u);
                assert.deepEqual([...(await o.table('Lines')).rows].sort(), [
                  [
                    '—',
                    'Blue chair, delivered to the hall',
                    '40.00 CAD',
                    '—',
                    '—',
                  ],
                  ['—', 'Oak table (TB-2)', '100.00 CAD', '—', '—'],
                ]);
                o.assertClean('while billing and issuing');
                o.stop();
                // The PDF is made from the issued invoice's stored lines.
                const files = (more: Record<string, string>) => {
                  const url = new URL('/documents', app.baseUrl);
                  url.search = new URLSearchParams({
                    surface: id('surface', 'custom_invoice_detail'),
                    record: invoice,
                    company: COMPANY,
                    ...more,
                  }).toString();
                  return url;
                };
                const made = await fetch(
                  files({
                    template: TEMPLATE,
                    mode: 'generate',
                    retryKey: randomUUID(),
                  }),
                  { method: 'POST', headers: { origin: app.baseUrl } },
                );
                assert.equal(made.status, 201, await made.clone().text());
                const { versionId, linkId } = (await made.json()) as {
                  versionId: string;
                  linkId: string;
                };
                const printed = await fetch(
                  files({ mode: 'download', version: versionId, link: linkId }),
                );
                assert.equal(printed.status, 200, await printed.clone().text());
                const text = documentPdfText(
                  Buffer.from(await printed.arrayBuffer()),
                );
                assert.match(text, /Blue chair, delivered to the hall/u);
                assert.match(text, /Oak table \(TB-2\)/u);
                // Words on an issued invoice never change.
                const [line] = await w.lines(invoice);
                await assert.rejects(
                  w.update('invoice_lines', line!.id, { item: 'Another' }),
                );
                assert.equal(
                  (await w.lines(invoice))[0]!.revision,
                  line!.revision,
                );
              });
            },
          );

          await t.test(
            'Issue needs its own invoice line and its own source in this company',
            async () => {
              const order = await w.order('Company proof', [
                { product: w.chair, amount: '40' },
              ]);
              const { documentId } = await w.press(order);
              await w.update('invoice', documentId, { document_date: w.day });
              const confirmed = await w.reviewed(documentId, '40');
              const [line] = await w.lines(documentId);
              const away = randomUUID();
              // Isolated fixture only. Leave the identical ID, revision and
              // amount elsewhere with no matching record here. The real
              // gateway gets the very same confirmation on every attempt.
              const place = async (
                local: string,
                record: string,
                from: string,
                to: string,
              ) => {
                const fixture = await pool.connect();
                try {
                  await fixture.query('BEGIN');
                  await fixture.query(
                    "SET LOCAL session_replication_role='replica'",
                  );
                  const moved = await fixture.query(
                    `UPDATE ${table(local)} SET legal_entity_id=$1
                      WHERE tenant_id=$2 AND environment_id=$3 AND record_id=$4 AND legal_entity_id=$5`,
                    [to, w.scope[0], w.scope[1], record, from],
                  );
                  assert.equal(moved.rowCount, 1);
                  await fixture.query('COMMIT');
                } catch (error) {
                  await fixture.query('ROLLBACK');
                  throw error;
                } finally {
                  fixture.release();
                }
              };
              await place('invoice_lines', line!.id, COMPANY, away);
              try {
                assert.match(
                  await w.issueAs(confirmed),
                  /^openItem\.linesChanged/u,
                  'another company supplied the invoice amount',
                );
              } finally {
                await place('invoice_lines', line!.id, away, COMPANY);
              }
              await place('order_lines', order.lines[0]!, COMPANY, away);
              try {
                assert.match(
                  await w.issueAs(confirmed),
                  /^openItem\.lineSourceChanged/u,
                  'a foreign source supported an invoice here',
                );
              } finally {
                await place('order_lines', order.lines[0]!, away, COMPANY);
              }
              assert.equal(await w.issueAs(confirmed), 'succeeded');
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
                'openItem.lineSourceChanged · “Blue chair (CH-1)” was changed by hand after it was drafted (Amount), and that is part of what it bills. Use “Bill lines” again to put back what is billed.',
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

          await t.test(
            'typed words stay while the button would still say the same',
            async () => {
              const order = await w.order('Order 3', [
                { product: w.chair, amount: '40' },
                { product: w.table1, amount: '100' },
              ]);
              const { documentId } = await w.press(order);
              const [chair, oak] = await w.lines(documentId);
              await w.update('invoice_lines', chair!.id, {
                item: 'Hall chair',
                remark: 'Second floor',
              });
              await w.update('invoice_lines', oak!.id, { item: 'Hall table' });
              // The order's lines both move; only the table's amount does.
              await w.update('order_lines', order.lines[0]!, {
                site_note: 'By the window',
              });
              await w.update('order_lines', order.lines[1]!, { amount: '90' });
              assert.equal(
                await w.issue(documentId, '140'),
                'openItem.lineSourceChanged · What “Hall chair” was billed from changed after the line was drafted. Use “Bill lines” again to draft it as it is now, then issue the invoice.',
              );
              const again = await w.press(order);
              assert.deepEqual([again.drafted, again.withdrawn], [2, 2]);
              assert.deepEqual(await w.said(documentId), [
                ['Hall chair', '40'],
                ['Oak table (TB-2)', '90'],
              ]);
              assert.deepEqual(again.notes, [notKept('Hall table')]);
              // And drafted again once more: they are still a person's words.
              await w.update('order_lines', order.lines[0]!, {
                site_note: 'By the door',
              });
              assert.deepEqual((await w.press(order)).notes, []);
              assert.deepEqual((await w.said(documentId))[0], [
                'Hall chair',
                '40',
              ]);
              // Kept words are the new line's own: they may be corrected again.
              const [kept] = await w.lines(documentId);
              await w.update('invoice_lines', kept!.id, {
                item: 'Hall chair 2',
              });
              assert.equal(await w.issue(documentId, '130'), 'succeeded');
              assert.deepEqual(await w.said(documentId), [
                ['Hall chair 2', '40'],
                ['Oak table (TB-2)', '90'],
              ]);
            },
          );

          await t.test(
            'typed words never stay beside other goods at the same amount',
            async () => {
              const order = await w.order('Order 3b', [
                { description: 'Oak door', amount: '40' },
                { product: w.chair, amount: '50' },
                { description: 'Shelf', quantity: '2', amount: '60' },
                { description: 'Pump', serial: 'SN-7', amount: '65' },
                { description: 'Lamp', amount: '70' },
              ]);
              const { documentId } = await w.press(order);
              const drafted = await w.lines(documentId);
              const typed = [
                'Oak door, left hinge',
                'Hall chair',
                'Two oak shelves',
                'Pump, fitted',
                'Lamp with a green shade',
              ];
              for (const [k, item] of typed.entries())
                await w.update('invoice_lines', drafted[k]!.id, { item });
              const [door, seat, shelf, pump, lamp] = order.lines;
              await w.update('order_lines', door!, {
                description: 'Pine door',
              });
              // A link of an owner's own line table has no edit of its own here.
              await pool.query(
                `UPDATE ${table('order_lines')} SET ${physicalNameFor('column', `${relation('order_lines_product')}/target-record-id`)}=$2, revision=revision+1 WHERE record_id=$1`,
                [seat, w.table1],
              );
              await w.update('order_lines', shelf!, { quantity: '4' });
              await w.update('order_lines', pump!, { serial: 'SN-8' });
              await w.update('order_lines', lamp!, { site_note: 'Fragile' });
              const again = await w.press(order);
              assert.deepEqual(await w.said(documentId), [
                ['Pine door', '40'],
                ['Oak table (TB-2)', '50'],
                ['Shelf', '60'],
                ['Pump', '65'],
                ['Lamp with a green shade', '70'],
              ]);
              assert.equal(again.notes.length, 1);
              for (const [k, words] of typed.entries())
                assert.equal(again.notes[0]!.includes(`“${words}”`), k < 4);
              assert.equal(await w.issue(documentId, '285'), 'succeeded');
            },
          );

          await t.test(
            'where the button says nothing, typed words stay only while the billed line is as it was',
            async () => {
              const type = async (invoice: string, words: string[]) => {
                const drafted = await w.lines(invoice);
                assert.ok(drafted.every(({ item }) => item === null));
                for (const [k, item] of words.entries())
                  await w.update('invoice_lines', drafted[k]!.id, { item });
              };
              const old = await w.order(
                'Order 3d',
                [
                  { description: 'Oak door', amount: '40' },
                  { description: 'Lamp', amount: '50' },
                ],
                'old_order',
              );
              const { documentId } = await w.press(old);
              await type(documentId, ['Oak door, left hinge', 'Lamp, green']);
              await w.update('old_order_lines', old.lines[0]!, {
                description: 'Pine door',
              });
              // A yes or no is nothing a person would have described.
              await w.update('old_order_lines', old.lines[1]!, {
                urgent: true,
              });
              const again = await w.press(old);
              assert.deepEqual(await w.said(documentId), [
                [null, '40'],
                ['Lamp, green', '50'],
              ]);
              assert.deepEqual(again.notes, [notKept('Oak door, left hinge')]);
              assert.equal(await w.issue(documentId, '90'), 'succeeded');

              // The same button that writes words, where it found none.
              const blank = await w.order('Order 3e', [
                { amount: '40' },
                { amount: '50' },
              ]);
              const second = (await w.press(blank)).documentId;
              await type(second, ['A door', 'A lamp']);
              await w.update('order_lines', blank.lines[0]!, {
                site_note: 'A window',
              });
              await w.update('order_lines', blank.lines[1]!, { urgent: true });
              const told = await w.press(blank);
              assert.deepEqual(await w.said(second), [
                [null, '40'],
                ['A lamp', '50'],
              ]);
              assert.ok(told.notes.includes(notKept('A door')));

              // A name the presser may not read, and another product.
              const hidden = await w.order('Order 3f', [
                { product: w.chair, amount: '40' },
              ]);
              const restore = await w.withhold(
                id('permission', 'custom_product_read'),
              );
              try {
                const third = (await w.press(hidden)).documentId;
                await type(third, ['Hall chair']);
                await pool.query(
                  `UPDATE ${table('order_lines')} SET ${physicalNameFor('column', `${relation('order_lines_product')}/target-record-id`)}=$2, revision=revision+1 WHERE record_id=$1`,
                  [hidden.lines[0], w.table1],
                );
                const { notes } = await w.press(hidden);
                assert.deepEqual(await w.said(third), [[null, '40']]);
                assert.ok(notes.includes(notKept('Hall chair')));
              } finally {
                await restore();
              }
            },
          );

          await t.test(
            'where the button says nothing: a link, a number, a date, a choice or a note of the line loses them; a stage or a form saved as it was does not',
            async () => {
              const colour = (name: string) =>
                id('option', `custom_old_order_lines_colour_${name}`);
              const order = await w.order(
                'Old 1b',
                [
                  {
                    description: 'Oak door',
                    colour: colour('red'),
                    amount: '40',
                  },
                  { product: w.chair, amount: '50' },
                  { description: 'Shelf', quantity: '2', amount: '60' },
                  { description: 'Pump', wanted_on: w.day, amount: '65' },
                  { description: 'Crate', amount: '70' },
                  { description: 'Lamp', amount: '75' },
                  { description: 'Rug', amount: '80' },
                  { description: 'Vase', amount: '85' },
                ],
                'old_order',
              );
              const { documentId } = await w.press(order);
              const typed = [
                'Red oak door',
                'Hall chair',
                'Two oak shelves',
                'Pump for this week',
                'Crate, unmarked',
                'Lamp with a green shade',
                'Rug, rolled',
                'Vase, wrapped',
              ];
              const drafted = await w.lines(documentId);
              for (const [k, item] of typed.entries())
                await w.update('invoice_lines', drafted[k]!.id, { item });
              const [door, seat, shelf, pump, crate, lamp, rug, vase] =
                order.lines;
              const line = (
                recordId: string,
                patch: Record<string, string | boolean>,
              ) => w.update('old_order_lines', recordId, patch);
              // A choice, a link, a number, a date and a note: other goods.
              await line(door!, { colour: colour('blue') });
              await pool.query(
                `UPDATE ${table('old_order_lines')} SET ${physicalNameFor('column', `${relation('old_order_lines_product')}/target-record-id`)}=$2, revision=revision+1 WHERE record_id=$1`,
                [seat, w.table1],
              );
              await line(shelf!, { quantity: '4' });
              await line(pump!, { wanted_on: '2030-01-31' });
              await line(crate!, { site_note: 'Marked “A”' });
              // A yes/no, a stage, and a form saved as it was: the same goods.
              await line(lamp!, { urgent: true });
              const pack = await w.world.invoke(
                'custom_old_order_lines_action_pack',
                {
                  recordId: rug!,
                  expectedRevision: await w.revisionOf('old_order_lines', rug!),
                },
              );
              assert.equal(pack.outcome, 'succeeded');
              await line(vase!, { description: 'Vase', quantity: '1' });
              const again = await w.press(order);
              assert.equal(again.drafted, 8);
              assert.deepEqual(await w.said(documentId), [
                [null, '40'],
                [null, '50'],
                [null, '60'],
                [null, '65'],
                [null, '70'],
                ['Lamp with a green shade', '75'],
                ['Rug, rolled', '80'],
                ['Vase, wrapped', '85'],
              ]);
              assert.equal(again.notes.length, 1);
              for (const [k, words] of typed.entries())
                assert.equal(again.notes[0]!.includes(`“${words}”`), k < 5);
              // Words carried over once are asked the same at the next press.
              await line(lamp!, { urgent: false });
              await line(rug!, { description: 'Mat' });
              assert.deepEqual((await w.press(order)).notes, [
                notKept('Rug, rolled'),
              ]);
              assert.deepEqual((await w.said(documentId)).slice(5), [
                ['Lamp with a green shade', '75'],
                [null, '80'],
                ['Vase, wrapped', '85'],
              ]);
              assert.equal(await w.issue(documentId, '525'), 'succeeded');
            },
          );

          await t.test(
            'what the button copies is billed, not words; a text nothing copies stays free',
            async () => {
              const order = await w.order('Order 3c', [
                { description: 'Pump', serial: 'SN-1', amount: '40' },
              ]);
              const { documentId } = await w.press(order);
              const [line] = await w.lines(documentId);
              await w.update('invoice_lines', line!.id, {
                item: 'Pump, fitted',
                remark: 'In the cellar',
              });
              await w.update('invoice_lines', line!.id, { serial: 'SN-2' });
              assert.equal(
                await w.issue(documentId, '40'),
                'openItem.lineSourceChanged · “Pump, fitted” was changed by hand after it was drafted (Serial), and that is part of what it bills. Use “Bill lines” again to put back what is billed.',
              );
              const again = await w.press(order);
              assert.deepEqual(again.notes, [
                notKept('Pump, fitted', 'In the cellar'),
              ]);
              const [fresh] = await w.lines(documentId);
              await w.update('invoice_lines', fresh!.id, {
                item: 'Pump, fitted',
                remark: 'In the cellar',
              });
              assert.equal(await w.issue(documentId, '40'), 'succeeded');
            },
          );

          await t.test(
            'an amount changed and changed back, or beside new words, is still refused',
            async () => {
              const order = await w.order('Order 4', [
                { description: 'Assembly', product: w.chair, amount: '40' },
              ]);
              const { documentId } = await w.press(order);
              assert.deepEqual(await w.said(documentId), [['Assembly', '40']]);
              const [line] = await w.lines(documentId);
              await w.update('invoice_lines', line!.id, {
                item: 'Assembly on site',
                amount: '30',
              });
              await w.update('invoice_lines', line!.id, { amount: '40' });
              assert.match(
                await w.issue(documentId, '40'),
                /^openItem\.lineSourceChanged · “Assembly on site” was changed by hand after it was drafted \(Amount\), and/u,
              );
              await w.press(order);
              // Its claim was touched, so the words typed on it are not kept.
              assert.deepEqual(await w.said(documentId), [['Assembly', '40']]);
            },
          );

          await t.test(
            'a line that moved with no record of what changed is refused, and named only to who may read it',
            async () => {
              const order = await w.order('Order 4b', [
                { product: w.chair, amount: '40' },
              ]);
              const { documentId } = await w.press(order);
              const [line] = await w.lines(documentId);
              await w.update('invoice_lines', line!.id, { item: 'Hall chair' });
              await pool.query(
                `UPDATE ${table('invoice_lines')} SET revision=revision+1 WHERE tenant_id=$1 AND record_id=$2`,
                [w.scope[0], line!.id],
              );
              const about =
                'was changed by hand after it was drafted, and that is part of what it bills. Use “Bill lines” again to put back what is billed.';
              assert.equal(
                await w.issue(documentId, '40'),
                `openItem.lineSourceChanged · “Hall chair” ${about}`,
              );
              const review = await w.reviewed(documentId, '40');
              const restore = await w.withhold(
                id('permission', 'custom_invoice_lines_read'),
              );
              assert.equal(
                await w.issueAs(review).finally(restore),
                `openItem.lineSourceChanged · A line of this invoice ${about}`,
              );
            },
          );

          await t.test(
            'a line taken off by hand is refused in words; the button puts it back',
            async () => {
              const order = await w.order('Order 5', [
                { product: w.chair, amount: '40' },
                { product: w.table1, amount: '100' },
              ]);
              const { documentId } = await w.press(order);
              const [chair] = await w.lines(documentId);
              const gone = await w.world.invoke(
                'custom_invoice_lines_archive',
                {
                  recordId: chair!.id,
                  expectedRevision: chair!.revision,
                },
              );
              assert.equal(gone.outcome, 'succeeded');
              assert.equal(
                await w.issue(documentId, '100'),
                'openItem.lineSourceChanged · A billed line was taken off this invoice by hand, so what it bills would be lost. Use “Bill lines” again: it drafts the line once more, or leaves it out when there is nothing left to bill.',
              );
              await w.press(order);
              assert.equal(await w.issue(documentId, '140'), 'succeeded');
            },
          );

          await t.test(
            'a button drafted before words existed writes none and names nothing',
            async () => {
              const order = await w.order(
                'Old 1',
                [{ product: w.chair, amount: '40' }],
                'old_order',
              );
              const result = await w.press(order);
              assert.deepEqual(result.notes, []);
              assert.deepEqual(await w.said(result.documentId), [[null, '40']]);
              assert.equal(await w.nameOf(result.documentId), null);
              // But its words may be typed, and the invoice issued.
              const [line] = await w.lines(result.documentId);
              await w.update('invoice_lines', line!.id, { item: 'A chair' });
              await assert.rejects(w.press(order), /Nothing new to bill/u);
              assert.equal(await w.issue(result.documentId, '40'), 'succeeded');
              assert.deepEqual(await w.said(result.documentId), [
                ['A chair', '40'],
              ]);
            },
          );

          await t.test(
            'a name the person pressing may not read is left out, and said',
            async () => {
              const order = await w.order('Order 6', [
                { product: w.chair, amount: '40' },
                { description: 'Delivery', product: w.table1, amount: '100' },
              ]);
              const restore = await w.withhold(
                id('permission', 'custom_product_read'),
                id('permission', 'custom_client_read'),
              );
              const result = await w.press(order).finally(restore);
              assert.deepEqual(await w.said(result.documentId), [
                [null, '40'],
                ['Delivery', '100'],
              ]);
              assert.deepEqual(result.notes, [
                '1 line does not say what is billed, because you may not read the name. Type the words on the draft before you issue it.',
              ]);
              assert.equal(
                await w.nameOf(result.documentId),
                `CAD 140.00 on ${w.day}`,
              );
            },
          );

          await t.test(
            'a long text is cut at a word, never refused',
            async () => {
              const long = 'A chair with a very long story '.repeat(7).trim();
              const order = await w.order('Order 7', [
                { description: long, amount: '40' },
              ]);
              const { documentId } = await w.press(order);
              assert.deepEqual(await w.said(documentId), [[long, '40']]);
              const name = `${'Widget '.repeat(33)}ending`;
              const product = await w.shared('product', { name, code: 'W-1' });
              const second = await w.order('Order 8', [
                { product, amount: '40' },
              ]);
              const [[words]] = (await w.said(
                (await w.press(second)).documentId,
              )) as [[string, string]];
              assert.ok(words.length <= 240, String(words.length));
              assert.match(words, / (?:Widget|ending)\.\.\.$/u);
            },
          );

          await t.test(
            'Collect: each line says the record it is for; its words may be corrected and stay',
            async () => {
              const visit = await w.world.create(
                'custom_visit',
                {
                  name: 'Visit 1',
                  currency: 'CAD',
                  hours: '2',
                  rate: '45',
                  done_on: w.day,
                },
                { client: w.client },
              );
              const moved = await w.world.invoke('custom_visit_action_finish', {
                recordId: visit.recordId,
                expectedRevision: visit.revision,
              });
              assert.equal(moved.outcome, 'succeeded');
              const invoice = (
                await w.world.create(
                  'custom_invoice',
                  {
                    name: 'December',
                    currency: 'CAD',
                    period_from: w.day,
                    period_to: w.day,
                  },
                  { client: w.client },
                )
              ).recordId;
              let told: string[] = [];
              const collect = async () =>
                w.world
                  .invoke('custom_invoice_collect_generate', {
                    recordId: invoice,
                    expectedRevision: await w.revisionOf('invoice', invoice),
                  })
                  .then(
                    (result) => {
                      const said = result.capabilityResult as unknown as {
                        drafted: number;
                        notes: string[];
                      };
                      told = said.notes;
                      return said.drafted;
                    },
                    (error: unknown) => (error as Error).message,
                  );
              assert.equal(await collect(), 1);
              assert.deepEqual(await w.said(invoice), [['Visit 1', '90']]);
              const [line] = await w.lines(invoice);
              await w.update('invoice_lines', line!.id, {
                item: 'Repair at the hall',
              });
              assert.match(
                String(await collect()),
                /^Nothing new to collect/u,
                'corrected words made a collected record stale',
              );
              await w.update('invoice_lines', line!.id, { amount: '80' });
              assert.match(
                await w.issue(invoice, '80'),
                /“Repair at the hall” was changed by hand after it was drafted \(Amount\), .* Use “Collect visits” again/u,
              );
              assert.equal(await collect(), 1);
              assert.deepEqual(await w.said(invoice), [['Visit 1', '90']]);
              // Another name, or other hours at the same amount: fresh words.
              for (const [patch, says] of [
                [{ name: 'Visit 2' }, 'Visit 2'],
                [{ hours: '3', rate: '30' }, 'Visit 2'],
              ] as const) {
                const [old] = await w.lines(invoice);
                await w.update('invoice_lines', old!.id, {
                  item: 'Repair at the hall',
                });
                await w.update('visit', visit.recordId, patch);
                assert.equal(await collect(), 1);
                assert.deepEqual(await w.said(invoice), [[says, '90']]);
                assert.deepEqual(told, [notKept('Repair at the hall')]);
              }
              const [fresh] = await w.lines(invoice);
              await w.update('invoice_lines', fresh!.id, {
                item: 'Repair at the hall',
              });
              assert.equal(await w.issue(invoice, '90'), 'succeeded');
            },
          );

          await t.test(
            'Collect: a record moved to a stage that is not billed is refused for its stage, never for a change',
            async () => {
              // A customer of its own: another test's records never join it.
              const client = await w.shared('client', { name: 'Birch' });
              const visit = await w.world.create(
                'custom_visit',
                {
                  name: 'Visit 8',
                  currency: 'CAD',
                  hours: '2',
                  rate: '45',
                  done_on: w.day,
                },
                { client },
              );
              const move = async (step: string) => {
                const moved = await w.world.invoke(
                  `custom_visit_action_${step}`,
                  {
                    recordId: visit.recordId,
                    expectedRevision: await w.revisionOf(
                      'visit',
                      visit.recordId,
                    ),
                  },
                );
                assert.equal(moved.outcome, 'succeeded');
              };
              await move('finish');
              const invoice = (
                await w.world.create(
                  'custom_invoice',
                  {
                    name: 'January',
                    currency: 'CAD',
                    period_from: w.day,
                    period_to: w.day,
                  },
                  { client },
                )
              ).recordId;
              const collect = async () =>
                w.world.invoke('custom_invoice_collect_generate', {
                  recordId: invoice,
                  expectedRevision: await w.revisionOf('invoice', invoice),
                });
              await collect();
              await move('reopen');
              const planned =
                'openItem.lineSourceChanged · What “Visit 8” was billed from is Planned: the invoice can be issued once it is Done or Checked. Press “Finish” first.';
              assert.equal(await w.issue(invoice, '90'), planned);
              // Who may not read visits is not told where this one stands.
              const restore = await w.withhold(
                id('permission', 'custom_visit_read'),
              );
              try {
                assert.equal(
                  await w.issue(invoice, '90'),
                  'openItem.lineSourceChanged · What a line of this invoice was billed from is in a stage in which the invoice cannot be issued. Ask someone who may open that record.',
                );
              } finally {
                await restore();
              }
              // Back where it is billed: now it is a change, and the button helps.
              await move('finish');
              assert.match(
                await w.issue(invoice, '90'),
                /What “Visit 8” was billed from changed after the line was drafted\. Use “Collect visits” again/u,
              );
              await collect();
              assert.equal(await w.issue(invoice, '90'), 'succeeded');
            },
          );

          await t.test(
            'Collect that says nothing: typed words stay through a stage, not beside another name',
            async () => {
              // A customer of its own: another test's records never join it.
              const client = await w.shared('client', { name: 'Cedar' });
              const trip = await w.world.create(
                'custom_trip',
                {
                  name: 'Trip 1',
                  currency: 'CAD',
                  hours: '2',
                  rate: '45',
                  done_on: w.day,
                },
                { client },
              );
              const move = async (step: string) => {
                const moved = await w.world.invoke(
                  `custom_trip_action_${step}`,
                  {
                    recordId: trip.recordId,
                    expectedRevision: await w.revisionOf('trip', trip.recordId),
                  },
                );
                assert.equal(moved.outcome, 'succeeded');
              };
              await move('finish');
              const invoice = (
                await w.world.create(
                  'custom_invoice',
                  {
                    name: 'Trips',
                    currency: 'CAD',
                    period_from: w.day,
                    period_to: w.day,
                  },
                  { client },
                )
              ).recordId;
              const collect = async () => {
                const result = await w.world.invoke(
                  'custom_invoice_collect_generate',
                  {
                    recordId: invoice,
                    expectedRevision: await w.revisionOf('invoice', invoice),
                  },
                );
                return (
                  result.capabilityResult as unknown as { notes: string[] }
                ).notes;
              };
              await collect();
              const [line] = await w.lines(invoice);
              assert.equal(line!.item, null);
              await w.update('invoice_lines', line!.id, {
                item: 'To the hall',
              });
              await move('check');
              assert.deepEqual(await collect(), []);
              assert.deepEqual(await w.said(invoice), [['To the hall', '90']]);
              await w.update('trip', trip.recordId, { name: 'Trip 2' });
              assert.deepEqual(await collect(), [notKept('To the hall')]);
              assert.deepEqual(await w.said(invoice), [[null, '90']]);
            },
          );

          await t.test(
            'two people: words saved while another issues are issued only after a new review',
            async () => {
              for (let round = 0; round < 4; round += 1) {
                const order = await w.order(`Order 9.${String(round)}`, [
                  { product: w.chair, amount: '40' },
                ]);
                const { documentId } = await w.press(order);
                await w.update('invoice', documentId, { document_date: w.day });
                const review = await w.reviewed(documentId, '40');
                const [line] = await w.lines(documentId);
                const words = `Corrected ${String(round)}`;
                const [issued, saved] = await Promise.all([
                  w.issueAs(review),
                  w.update('invoice_lines', line!.id, { item: words }).then(
                    () => 'saved',
                    () => 'refused',
                  ),
                ]);
                const now = (await w.said(documentId))[0]![0];
                // One of them wins; what each was told is what is stored.
                if (saved === 'saved') {
                  assert.equal(now, words);
                  assert.match(issued, /^openItem\.linesChanged/u);
                  assert.equal(await w.issue(documentId, '40'), 'succeeded');
                } else {
                  assert.equal(issued, 'succeeded');
                  assert.equal(now, 'Blue chair (CH-1)');
                }
              }
            },
          );

          await t.test(
            'words added to a live button: the next press says them, on its open draft too, and an issued invoice keeps what it said',
            async () => {
              const before = await w.order(
                'Old 2',
                [{ product: w.chair, amount: '40' }],
                'old_order',
              );
              const issued = (await w.press(before)).documentId;
              assert.equal(await w.issue(issued, '40'), 'succeeded');
              const open = await w.order(
                'Old 3',
                [
                  { product: w.chair, amount: '40' },
                  { product: w.table1, amount: '100' },
                ],
                'old_order',
              );
              const draft = (await w.press(open)).documentId;
              const [, oak] = await w.lines(draft);
              await w.update('invoice_lines', oak!.id, { item: 'Typed' });
              const opened = await openCustomizeService({
                compiledApplication,
                databaseUrl,
                tenantSlug: 'invoice-words',
              });
              try {
                const { wordedButtons = [] } = await opened.service.targets();
                const button = wordedButtons.find(
                  (one) => one.source === entity('old_order'),
                )!;
                const { member } = draftButtonWords(
                  wordedButtons,
                  button,
                  undefined,
                );
                const drafted = await opened.service.draft(
                  member,
                  'visualBuilder',
                );
                assert.ok(
                  drafted.status === 'drafted',
                  JSON.stringify(drafted),
                );
                assert.match(
                  drafted.renderedDiff,
                  /each line it drafts now carries words, saying in “Item” what is billed/u,
                );
                await opened.service.approve(drafted.patchId);
                const live = await opened.service.activate(drafted.patchId);
                assert.equal(live.status, 'activated');
              } finally {
                await opened.close();
              }
              const again = await w.press(open);
              assert.equal(again.documentId, draft);
              assert.deepEqual(again.notes, [notKept('Typed')]);
              assert.deepEqual(await w.said(draft), [
                ['Blue chair (CH-1)', '40'],
                ['Oak table (TB-2)', '100'],
              ]);
              assert.deepEqual(await w.said(issued), [[null, '40']]);
              assert.equal(await w.issue(draft, '140'), 'succeeded');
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
