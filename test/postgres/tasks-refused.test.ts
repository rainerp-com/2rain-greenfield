// postgres-suite: postgres-sales-tasks
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { randomUUID } from 'node:crypto';

import type { Pool } from 'pg';

import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { startErpProcess, type ErpProcess } from '../helpers/erp-process.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

// BATCH-249E: a Task whose step its own door plainly refused must not lock
// the person out. The ruling (over TASKS-SURVIVE-3 B1/M2): an unfinished
// journal is running, unknown or refused; only running and unknown protect
// against doing something twice. A refused one is recorded at once, offers
// Dismiss at once, says "was refused" with its reason; the starter's restart
// dismisses it (same audit line); another person's blocks no one; Finish
// stays possible and may be refused again. Lost answers and a SIGKILL stay
// unknown and still block. The counter sale of the order-entry fixture is
// refused at its reservation when the order asks for more than is on hand.

const ns = 'northstar.app';
const action = `${ns}:action.counter_sale_paid`;
const label = 'Counter sale: take payment';
const manager = 'northstar-demo-actor=manager';
const input = (local: string) => `${ns}:input.${local}`;
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

async function post(
  base: string,
  path: string,
  form: Record<string, string>,
  cookie?: string,
) {
  const response = await fetch(new URL(path, base), {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      ...(cookie ? { cookie } : {}),
    },
    body: new URLSearchParams(form).toString(),
    redirect: 'manual',
  });
  return {
    status: response.status,
    html: await response.text(),
    cookies: response.headers.getSetCookie(),
  };
}
async function get(base: string, path: string, cookie?: string) {
  const response = await fetch(new URL(path, base), {
    headers: cookie ? { cookie } : {},
  });
  return { status: response.status, html: await response.text() };
}
const decode = (value: string) =>
  value
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&amp;/gu, '&');
function form(html: string, button: string) {
  for (const match of html.matchAll(
    /<form[^>]*method="post"[^>]*action="([^"]*)"[^>]*>([\s\S]*?)<\/form>/gu,
  )) {
    if (!new RegExp(`<button[^>]*>${button}</button>`, 'u').test(match[2]!))
      continue;
    const fields: Record<string, string> = {};
    for (const field of match[2]!.matchAll(
      /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
    ))
      fields[decode(field[1]!)] = decode(field[2]!);
    return { action: decode(match[1]!), fields };
  }
  assert.fail(`no form with a "${button}" button`);
}
function hidden(html: string, name: string): string {
  const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(
    html,
  )?.[1];
  assert.ok(value, `no ${name}: ${said(html)}`);
  return value;
}
/** The page without its scripts: their comments are no words to a person. */
function shown(html: string): string {
  return html.replace(/<script\b[\s\S]*?<\/script[^>]*>/giu, ' ');
}
function said(html: string): string {
  const alerts = [
    ...html.matchAll(
      /<(?:p|div|section)[^>]*role="(?:alert|status)"[^>]*>([\s\S]*?)<\/(?:p|div|section)>/gu,
    ),
  ]
    .map((m) =>
      decode(
        m[1]!
          .replace(/<[^>]+>/gu, ' ')
          .replace(/\s+/gu, ' ')
          .trim(),
      ),
    )
    .filter(Boolean)
    .join(' | ');
  return alerts || html.replace(/<[^>]+>/gu, ' ').slice(-600);
}
function taskCookie(response: { cookies: readonly string[] }): string {
  const set = response.cookies.find((cookie) =>
    cookie.startsWith('northstar-task-'),
  );
  assert.ok(set, 'the review set no Task cookie');
  return set.split(';')[0]!;
}
function databaseUrl(pool: Pool): string {
  const o = pool.options as {
    user: string;
    host: string;
    port: number;
    database: string;
  };
  return `postgresql://${o.user}@${o.host}:${String(o.port)}/${o.database}`;
}

test(
  'BATCH-249E: a Task step its own door refused leaves a refused journal that never locks anyone out; lost answers and a SIGKILL stay unknown and block',
  { timeout: 1_200_000 },
  async (t) => {
    await withOrderEntryFixture(async (fixture) => {
      const processes: ErpProcess[] = [];
      let B = await startErpProcess(databaseUrl(fixture.pool), 'order-entry');
      processes.push(B);
      try {
        const draft = async (quantity: string) => {
          const order = await fixture.create('sales_order', {
            customer_party_id: fixture.customer,
            order_date: new Date().toISOString(),
            requested_date: null,
            currency: 'CAD',
            notes: null,
            ship_to_name: 'Picked up at the counter',
            ship_to_street: '100 Industrial Way',
            ship_to_city: 'Calgary',
            ship_to_region: 'AB',
            ship_to_postal_code: 'T2P 0A1',
            ship_to_country: 'Canada',
          });
          await fixture.create(
            'sales_order_line',
            {
              item_id: fixture.item,
              unit_id: 'EA',
              line_number: '1',
              ordered_quantity: quantity,
              unit_price: '12.5',
            },
            { order: order.recordId },
          );
          return order.recordId;
        };
        const orderPath = (recordId: string) => {
          const target = new URL('http://x/');
          target.searchParams.set(
            'surface',
            `${ns}:surface.sales_order_detail`,
          );
          target.searchParams.set(
            `${ns}:parameter.commercial_order_get_legal_entity_scope`,
            fixture.scope,
          );
          target.searchParams.set('record', recordId);
          return target.pathname + target.search;
        };
        const entries = {
          [input('counter_location')]: fixture.location,
          [input('counter_method')]:
            `${ns}:option.customer_payment_method_cheque`,
          [input('counter_reference')]: 'CHQ-249E',
        };
        const open = async (base: string, order: string, cookie?: string) => {
          const started = await post(
            base,
            orderPath(order),
            { compositionAction: action },
            cookie,
          );
          return {
            started,
            token: /name="taskToken" value="([^"]+)"/u.exec(started.html)?.[1],
          };
        };
        /** Open, review and confirm the counter sale; the confirm's answer. */
        const confirm = async (order: string, cookie?: string) => {
          const opened = await open(B.baseUrl, order, cookie);
          assert.ok(opened.token, `not started: ${said(opened.started.html)}`);
          const review = await post(
            B.baseUrl,
            orderPath(order),
            {
              taskToken: opened.token,
              compositionAction: action,
              taskStage: 'prepare',
              ...entries,
            },
            cookie,
          );
          const taskCookieValue = taskCookie(review);
          const done = await post(
            B.baseUrl,
            orderPath(order),
            {
              taskToken: opened.token,
              compositionAction: action,
              taskStage: 'confirm',
              preparedId: hidden(review.html, 'preparedId'),
            },
            cookie,
          );
          return { done, token: opened.token, cookie: taskCookieValue };
        };
        const journal = async (order: string) =>
          (
            await fixture.pool.query<{
              journal_id: string;
              principal: string;
              next_run: number;
              run_labels: string[];
              refused_run: number | null;
              refused_reason: string | null;
              step_attempt: string | null;
              steps: number;
              inputs: number;
            }>(
              `SELECT j.journal_id::text, j.principal_id::text AS principal, j.next_run, j.run_labels,
                      j.refused_run, j.refused_reason, j.step_attempt::text,
                      (SELECT count(*)::int FROM platform.task_journal_steps s WHERE s.token_digest = j.token_digest) AS steps,
                      (SELECT count(*)::int FROM platform.task_journal_steps s
                        WHERE s.token_digest = j.token_digest) + (j.frame::text LIKE '%CHQ-249E%')::int AS inputs
                 FROM platform.task_journals j WHERE j.record_id = $1 ORDER BY j.started_at`,
              [order],
            )
          ).rows;
        const dismissals = async (order: string) =>
          (
            await fixture.pool.query<{
              by: string;
              done: string[];
              never: string[];
              unknown: string[];
            }>(
              `SELECT dismissed_by::text AS by, steps_done AS done, steps_never AS never, steps_unknown AS unknown
                 FROM platform.task_journal_dismissals WHERE record_id = $1 ORDER BY dismissed_at`,
              [order],
            )
          ).rows;
        const asPerson = async (
          principal: string,
          sql: string,
          values: unknown[],
        ) => {
          const { tenantId, environmentId } = fixture.app.runtime.identity;
          const client = await fixture.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL ROLE north_star_runtime');
            await client.query(
              `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                      set_config('north_star.principal_id',$3,true)`,
              [tenantId, environmentId, principal],
            );
            const rows = (
              await client.query<Record<string, unknown>>(sql, values)
            ).rows;
            await client.query('COMMIT');
            return rows;
          } finally {
            await client.query('ROLLBACK').catch(() => undefined);
            client.release();
          }
        };
        /** Payments and reservations the counter sale wrote for one order. */
        const receipts = async (order: string) =>
          (
            await fixture.pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM platform.semantic_operation_receipts r
                WHERE r.idempotency_key::text IN (
                  SELECT jsonb_array_elements_text(j.frame -> 'keys') FROM platform.task_journals j WHERE j.record_id = $1)`,
              [order],
            )
          ).rows[0]!.n;
        const dismissButton = new RegExp(
          `<button[^>]*>Dismiss ${label}</button>`,
          'u',
        );
        const finishButton = new RegExp(
          `<button[^>]*>Finish ${label}</button>`,
          'u',
        );
        /** A counter sale refused at its reservation (more than on hand). */
        const refusedSale = async (cookie?: string) => {
          const order = await draft('1000000');
          const { done, token, cookie: task } = await confirm(order, cookie);
          assert.doesNotMatch(done.html, /: done/u);
          const [row] = await journal(order);
          assert.ok(
            row,
            `no journal after a later refusal: ${said(done.html)}`,
          );
          return { order, done, token, task, row };
        };

        await t.test(
          'rulings 1-2: a later step its door refused is recorded refused at once, never running or unknown; the page says was refused with its reason, done and not done, and offers Dismiss at once',
          async () => {
            const { order, done, row } = await refusedSale();
            t.diagnostic(`the refusal: "${said(done.html)}"`);
            assert.ok(row.next_run > 0, 'refused at the first step');
            assert.equal(row.refused_run, row.next_run, JSON.stringify(row));
            assert.ok(row.refused_reason, 'no reason recorded');
            const status = (
              await asPerson(
                row.principal,
                'SELECT uncertain, running, refused_reason FROM platform.task_journal_on_record($1)',
                [order],
              )
            )[0]!;
            assert.deepEqual(
              { uncertain: status.uncertain, running: status.running },
              { uncertain: false, running: false },
              'a refused journal counts as unknown or running',
            );
            const page = await get(B.baseUrl, orderPath(order));
            const notice = said(page.html);
            t.diagnostic(`the record page: "${notice}"`);
            assert.match(
              notice,
              new RegExp(
                `${label} was started by you at \\d{1,2} \\w+ \\d{4}, \\d\\d:\\d\\d and was refused at ${literal(row.run_labels[row.next_run]!)}: `,
                'u',
              ),
            );
            const text = decode(page.html);
            assert.ok(text.includes(row.refused_reason!));
            assert.match(
              text,
              new RegExp(
                `Done, and staying done: ${literal(row.run_labels.slice(0, row.next_run).join(', '))}\\.`,
                'u',
              ),
            );
            assert.match(
              text,
              new RegExp(
                `Not done: ${literal(row.run_labels.slice(row.next_run).join(', '))}\\.`,
                'u',
              ),
            );
            assert.match(
              page.html,
              dismissButton,
              'Dismiss was not offered at once for a refused Task',
            );
            assert.match(page.html, finishButton);
            assert.doesNotMatch(page.html, /is still running/u);
            // Dismiss at once, in the database too (no two-minute wait).
            const dismissed = (
              await asPerson(
                row.principal,
                'SELECT platform.task_journal_dismiss($1::uuid, NULL, false, $2) AS v',
                [row.journal_id, 'Starter'],
              )
            )[0]!.v as { done: string[]; never: string[]; unknown: string[] };
            assert.deepEqual(dismissed.unknown, []);
            assert.deepEqual(
              dismissed.done,
              row.run_labels.slice(0, row.next_run),
            );
            assert.deepEqual(
              dismissed.never,
              row.run_labels.slice(row.next_run),
            );
            assert.deepEqual(await journal(order), []);
          },
        );

        /** A posted invoice of one shipped line (12.50) and its page. */
        const invoicePath = async () => {
          const now = new Date().toISOString();
          const order = await fixture.create('sales_order', {
            customer_party_id: fixture.customer,
            order_date: now,
            requested_date: now,
            currency: 'CAD',
            notes: null,
            ship_to_name: 'Picked up at the counter',
            ship_to_street: '100 Industrial Way',
            ship_to_city: 'Calgary',
            ship_to_region: 'AB',
            ship_to_postal_code: 'T2P 0A1',
            ship_to_country: 'Canada',
          });
          const line = await fixture.create(
            'sales_order_line',
            {
              item_id: fixture.item,
              unit_id: 'EA',
              line_number: '1',
              ordered_quantity: '1',
              unit_price: '12.5',
            },
            { order: order.recordId },
          );
          const ok = (answer: { outcome: string }, what: string) =>
            assert.equal(answer.outcome, 'succeeded', what);
          ok(
            await fixture.invoke('sales_order_release', {
              recordId: order.recordId,
              expectedRevision: order.revision,
            }),
            'release',
          );
          const reservation = await fixture.create(
            'reservation',
            {
              item_id: fixture.item,
              location_id: fixture.location,
              number: `RSV-${randomUUID()}`,
              quantity: '1',
              reason: 'BATCH-249E',
              state: `${ns}:option.reservation_state_draft`,
              unit_id: 'EA',
            },
            { order_line: line.recordId },
          );
          ok(
            await fixture.invoke('reservation_reserve', {
              recordId: reservation.recordId,
              expectedRevision: reservation.revision,
            }),
            'reserve',
          );
          const shipment = await fixture.create(
            'shipment',
            {
              carrier: 'Northline Freight',
              shipping_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
              shipping_reference: 'TRK-249E',
              state: `${ns}:option.shipment_state_draft`,
              kind: `${ns}:option.shipment_kind_initial`,
              effective_at: now,
              location_id: fixture.location,
              external_reference: null,
              reason_code: 'SHIP',
              reason_narrative: 'BATCH-249E',
              ship_to_name: 'Picked up at the counter',
              ship_to_street: '100 Industrial Way',
              ship_to_city: 'Calgary',
              ship_to_region: 'AB',
              ship_to_postal_code: 'T2P 0A1',
              ship_to_country: 'Canada',
            },
            { order: order.recordId },
          );
          await fixture.create(
            'shipment_line',
            {
              line_number: '1',
              item_id: fixture.item,
              quantity: '1',
              unit_id: 'EA',
              reversal_of_movement_id: null,
            },
            {
              shipment: shipment.recordId,
              order_line: line.recordId,
              reservation: reservation.recordId,
            },
          );
          ok(
            await fixture.invoke('shipment_post', {
              recordId: shipment.recordId,
              expectedRevision: shipment.revision,
            }),
            'ship',
          );
          const invoice = await fixture.create(
            'customer_invoice',
            {
              state: `${ns}:option.customer_invoice_state_draft`,
              invoice_date: now,
            },
            { order: order.recordId },
          );
          ok(
            await fixture.invoke('customer_invoice_post', {
              recordId: invoice.recordId,
              expectedRevision: invoice.revision,
            }),
            'invoice',
          );
          const orderPage = await get(B.baseUrl, orderPath(order.recordId));
          const href = [...orderPage.html.matchAll(/href="([^"]*)"/gu)]
            .map((match) => decode(match[1]!))
            .find(
              (value) =>
                value.includes('customer_invoice_detail') &&
                value.includes(invoice.recordId),
            );
          assert.ok(href, 'the order page links no invoice');
          return { path: href, recordId: invoice.recordId };
        };
        const invoiceAction = `${ns}:action.invoice_record_payment`;
        const payment = {
          [input('invoice_amount')]: '30',
          [input('invoice_method')]: `${ns}:option.customer_payment_method_eft`,
          [input('invoice_reference')]: 'EFT-249E',
        };
        /** Record payment of 30 on an invoice whose balance is 12.50. */
        const overpay = async (path: string, cookie?: string) => {
          const opened = await post(
            B.baseUrl,
            path,
            { compositionAction: invoiceAction },
            cookie,
          );
          const token = /name="taskToken" value="([^"]+)"/u.exec(
            opened.html,
          )?.[1];
          if (!token) return { opened, token };
          const review = await post(
            B.baseUrl,
            path,
            {
              taskToken: token,
              compositionAction: invoiceAction,
              taskStage: 'prepare',
              ...payment,
            },
            cookie,
          );
          const done = await post(
            B.baseUrl,
            path,
            {
              taskToken: token,
              compositionAction: invoiceAction,
              taskStage: 'confirm',
              preparedId: hidden(review.html, 'preparedId'),
            },
            cookie,
          );
          return { opened, token, done };
        };

        await t.test(
          "ruling 3: the starter starts the same Task again at once: their refused journal is dismissed with Dismiss's audit line and its typed values erased; another person's refused Task blocks no one and stays for its starter",
          async () => {
            const invoice = await invoicePath();
            const first = await overpay(invoice.path);
            assert.ok(first.done, `not started: ${said(first.opened.html)}`);
            assert.match(
              first.done.html,
              /RECEIVABLES_AMOUNT_EXCEEDS_BALANCE/u,
              said(first.done.html),
            );
            const [row] = await journal(invoice.recordId);
            assert.ok(row, 'no journal after the refused payment');
            assert.equal(row.next_run, 1);
            assert.equal(row.refused_run, 1);
            const typedBefore = await fixture.pool.query(
              `SELECT FROM platform.task_journals WHERE record_id = $1 AND frame::text LIKE '%EFT-249E%'`,
              [invoice.recordId],
            );
            assert.equal(typedBefore.rowCount, 1);
            // The starter presses Record payment again: it starts.
            const again = await post(B.baseUrl, invoice.path, {
              compositionAction: invoiceAction,
            });
            assert.match(
              again.html,
              /name="taskToken"/u,
              `the starter was locked out: ${said(again.html)}`,
            );
            assert.deepEqual(
              await journal(invoice.recordId),
              [],
              'the refused journal stayed',
            );
            const audit = await dismissals(invoice.recordId);
            assert.equal(audit.length, 1);
            assert.equal(audit[0]!.by, row.principal);
            assert.deepEqual(audit[0]!.done, row.run_labels.slice(0, 1));
            assert.deepEqual(audit[0]!.never, row.run_labels.slice(1));
            assert.deepEqual(audit[0]!.unknown, []);
            const typedAfter = await fixture.pool.query(
              `SELECT FROM platform.task_journals WHERE record_id = $1 AND frame::text LIKE '%EFT-249E%'`,
              [invoice.recordId],
            );
            assert.equal(typedAfter.rowCount, 0, 'what was typed survived');
            // The starter refused again; another person is not blocked by it.
            const second = await overpay(invoice.path);
            assert.ok(second.done);
            const [mine] = await journal(invoice.recordId);
            assert.equal(mine!.refused_run, 1);
            const managerPage = await get(B.baseUrl, invoice.path, manager);
            assert.match(
              decode(managerPage.html),
              /It does not stop anyone starting it again/u,
            );
            // BATCH-249F: the refusal's sentence is the starter's alone.
            assert.match(
              decode(managerPage.html),
              /Its reason is shown to the person who started it\./u,
            );
            assert.doesNotMatch(
              managerPage.html,
              /RECEIVABLES_AMOUNT_EXCEEDS_BALANCE/u,
              "another person's refusal sentence was shown",
            );
            const theirs = await overpay(invoice.path, manager);
            assert.ok(
              theirs.done,
              `another person's refused Task blocked: ${said(theirs.opened.html)}`,
            );
            const both = await journal(invoice.recordId);
            assert.equal(both.length, 2, "another person's journal went");
            assert.equal(both[0]!.journal_id, mine!.journal_id);
            assert.ok(both.every((value) => value.refused_run === 1));
            assert.equal((await dismissals(invoice.recordId)).length, 1);
            // A payment within the balance then starts and posts once; the
            // starter's own refused journal is dismissed as it starts.
            const balance = await post(B.baseUrl, invoice.path, {
              compositionAction: invoiceAction,
            });
            assert.match(balance.html, /name="taskToken"/u, said(balance.html));
            assert.equal((await journal(invoice.recordId)).length, 1);
            assert.equal((await dismissals(invoice.recordId)).length, 2);
          },
        );

        await t.test(
          'ruling 4: a step that committed but whose answer was lost, and a SIGKILL during the step, stay unknown and still block',
          async () => {
            /** Kill B while `table` waits on a held lock; a fresh B. */
            const killDuring = async (
              order: string,
              table: string,
              event: 'INSERT' | 'UPDATE',
              when: string,
            ) => {
              await fixture.pool.query(`
                CREATE FUNCTION public.tasks_refused_hold() RETURNS trigger
                LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
                BEGIN PERFORM pg_advisory_xact_lock_shared(774491); RETURN NEW; END $$;
                GRANT EXECUTE ON FUNCTION public.tasks_refused_hold() TO PUBLIC;
                CREATE TRIGGER tasks_refused_hold BEFORE ${event} ON ${table}
                  FOR EACH ROW WHEN (${when}) EXECUTE FUNCTION public.tasks_refused_hold();`);
              const holder = await fixture.pool.connect();
              try {
                await holder.query('SELECT pg_advisory_lock(774491)');
                const confirming = confirm(order).catch(() => null);
                let waiting = 0;
                for (let i = 0; i < 600 && !waiting; i++) {
                  await new Promise((resolve) => setTimeout(resolve, 100));
                  waiting = (
                    await fixture.pool.query<{ n: number }>(
                      `SELECT count(*)::int AS n FROM pg_stat_activity
                        WHERE wait_event_type = 'Lock' AND wait_event = 'advisory'`,
                    )
                  ).rows[0]!.n;
                }
                assert.equal(waiting, 1, `never reached ${table} (${when})`);
                await B.kill();
                assert.equal(
                  await confirming,
                  null,
                  'the killed process answered',
                );
                // BATCH-249F (join with 249D): a journal boundary is one
                // statement outside a transaction of its own, which the
                // database would still commit after its process died; its
                // backend is ended too, as tasks-survive-today's helper does.
                await holder.query(
                  `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND wait_event = 'advisory' AND pid <> pg_backend_pid()`,
                );
              } finally {
                await holder.query('SELECT pg_advisory_unlock(774491)');
                holder.release();
                await fixture.pool.query(
                  `DROP TRIGGER tasks_refused_hold ON ${table};
                   DROP FUNCTION public.tasks_refused_hold();`,
                );
                B = await startErpProcess(
                  databaseUrl(fixture.pool),
                  'order-entry',
                );
                processes.push(B);
              }
            };
            const blocked = async (order: string, why: string) => {
              const [row] = await journal(order);
              assert.ok(row, `${why}: no journal`);
              assert.equal(row.refused_run, null, `${why}: recorded refused`);
              // Past the two-minute window: no longer running, still unknown.
              await fixture.pool.query(
                `UPDATE platform.task_journals SET touched_at = touched_at - interval '3 minutes' WHERE record_id = $1`,
                [order],
              );
              const page = await get(B.baseUrl, orderPath(order));
              assert.match(page.html, /may already be done/u, why);
              assert.doesNotMatch(shown(page.html), /was refused/u, why);
              const again = await open(B.baseUrl, order);
              assert.equal(again.token, undefined, `${why}: not blocked`);
              assert.match(
                said(again.started.html),
                /did not finish\. Finish it or dismiss it from the record page first\./u,
              );
              return row;
            };
            // (a) the first step committed, its answer lost before the
            // journal recorded it: a receipt exists under its key. (A later
            // step moves the order out of draft, where the Task is no longer
            // offered at all.)
            const lost = await draft('1');
            await killDuring(
              lost,
              'platform.task_journal_steps',
              'UPDATE',
              'NEW.run = 0 AND OLD.committed_at IS NULL',
            );
            const lostRow = await blocked(lost, 'committed, answer lost');
            assert.equal(await receipts(lost), 1);
            assert.equal(lostRow.next_run, 0);
            // (b) SIGKILL while the step's own business write waits.
            const salesOrder = (await governedStorageTarget()).entities.find(
              (value) => value.entityId === `${ns}:entity.sales_order`,
            )!;
            const killed = await draft('1');
            await killDuring(
              killed,
              fulfillmentTable(salesOrder),
              'UPDATE',
              'true',
            );
            await blocked(killed, 'killed during the step');
            assert.equal(await receipts(killed), 0);
          },
        );

        await t.test(
          'ruling 4 (database): a refusal is recorded only by the attempt that wrote the step last and only with no receipt under its key',
          async () => {
            const { order, token, row } = await refusedSale();
            const stale = row.step_attempt!;
            // A Finish elsewhere writes the step again: a new attempt, and
            // the refusal is cleared (the step may be executing).
            const later = randomUUID();
            await asPerson(
              row.principal,
              'SELECT platform.task_journal_step($1, NULL, $2, $3::jsonb, $4::uuid) AS v',
              [token, row.next_run, '{}', later],
            );
            const [moved] = await journal(order);
            assert.equal(moved!.refused_run, null);
            const status = (
              await asPerson(
                row.principal,
                'SELECT running FROM platform.task_journal_on_record($1)',
                [order],
              )
            )[0]!;
            assert.equal(status.running, true);
            const staleAnswer = (
              await asPerson(
                row.principal,
                'SELECT platform.task_journal_refused($1, NULL, $2, $3::uuid, $4) AS v',
                [token, row.next_run, stale, 'Stale refusal.'],
              )
            )[0]!.v;
            assert.equal(
              staleAnswer,
              false,
              'a stale attempt recorded refused',
            );
            assert.equal((await journal(order))[0]!.refused_run, null);
            // A receipt under the step's key: never refused, even by the
            // attempt that wrote it last.
            const key = (
              await fixture.pool.query<{ key: string }>(
                `SELECT frame -> 'keys' ->> next_run AS key FROM platform.task_journals WHERE record_id = $1`,
                [order],
              )
            ).rows[0]!.key;
            const copied = await fixture.pool.query(
              `INSERT INTO platform.semantic_operation_receipts
                 SELECT (jsonb_populate_record(r, jsonb_build_object('idempotency_key', $2::text))).*
                   FROM platform.semantic_operation_receipts r
                  WHERE r.idempotency_key::text IN (
                    SELECT frame -> 'keys' ->> 0 FROM platform.task_journals WHERE record_id = $1)
                  LIMIT 1`,
              [order, key],
            );
            assert.equal(copied.rowCount, 1);
            const receiptAnswer = (
              await asPerson(
                row.principal,
                'SELECT platform.task_journal_refused($1, NULL, $2, $3::uuid, $4) AS v',
                [token, row.next_run, later, 'Refused over a receipt.'],
              )
            )[0]!.v;
            assert.equal(receiptAnswer, false, 'refused over a receipt');
            assert.equal((await journal(order))[0]!.refused_run, null);
          },
        );

        await t.test(
          'ruling 5: Finish on a refused Task is offered, runs the step again and is refused again; the Task stays refused and dismissable at once',
          async () => {
            const { order, task, row } = await refusedSale();
            const page = await get(B.baseUrl, orderPath(order), task);
            const finish = form(page.html, `Finish ${label}`);
            const answer = await post(
              B.baseUrl,
              finish.action,
              { ...finish.fields, taskStage: 'finish' },
              task,
            );
            t.diagnostic(`Finish on a refused Task: "${said(answer.html)}"`);
            assert.doesNotMatch(answer.html, /: done/u);
            const [after] = await journal(order);
            assert.ok(after);
            assert.equal(after.next_run, row.next_run);
            assert.equal(after.refused_run, row.next_run);
            assert.notEqual(after.step_attempt, row.step_attempt);
            const again = await get(B.baseUrl, orderPath(order), task);
            assert.match(shown(again.html), /was refused/u);
            assert.match(again.html, dismissButton);
          },
        );

        // BATCH-249F (R1, R3): a refusal is certain only when no earlier
        // attempt of the step may still commit, and only for a door's "no",
        // never for "busy", "timed out" or "lost".
        const onHand = async () => {
          const target = await governedStorageTarget();
          const entity = target.entities.find(
            (value) => value.entityId === `${ns}:entity.posted_stock_balance`,
          )!;
          const column = (name: string) =>
            fulfillmentColumn(entity, `posted_stock_balance_${name}`);
          const rows = await fixture.pool.query<{ quantity: string }>(
            `SELECT "${column('posted_quantity')}"::text AS quantity FROM ${fulfillmentTable(entity)}
              WHERE tenant_id = $1 AND environment_id = $2 AND "${column('item_id')}"::text = $3
                AND "${column('location_id')}"::text = $4 AND archived_at IS NULL`,
            [
              fixture.app.runtime.identity.tenantId,
              fixture.app.runtime.identity.environmentId,
              fixture.item,
              fixture.location,
            ],
          );
          return rows.rows.reduce(
            (total, row) => total + Number(row.quantity),
            0,
          );
        };
        const shipReceipts = async () =>
          (
            await fixture.pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM platform.semantic_operation_receipts WHERE action_id = 'northstar.sales:capability.fulfillment'`,
            )
          ).rows[0]!.n;
        const advisoryWaiters = async () =>
          (
            await fixture.pool.query<{ pid: number }>(
              `SELECT pid FROM pg_stat_activity
                WHERE wait_event_type = 'Lock' AND wait_event = 'advisory'`,
            )
          ).rows.map((row) => row.pid);
        const waitForWaiters = async (count: number, what: string) => {
          let pids: number[] = [];
          for (let i = 0; i < 600 && pids.length !== count; i++) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            pids = await advisoryWaiters();
          }
          assert.equal(pids.length, count, `never reached ${what}`);
          return pids;
        };
        /** Hold every stock posting of a shipment as it writes its receipt (after its stock locks). */
        const holdShipmentPost = async (key: number) => {
          await fixture.pool.query(`
            CREATE OR REPLACE FUNCTION public.tasks_refused_hold_at() RETURNS trigger
            LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog SET lock_timeout = 0 AS $$
            BEGIN PERFORM pg_advisory_xact_lock_shared(TG_ARGV[0]::bigint); RETURN NEW; END $$;
            GRANT EXECUTE ON FUNCTION public.tasks_refused_hold_at() TO PUBLIC;
            CREATE TRIGGER tasks_refused_hold_post BEFORE INSERT ON platform.semantic_operation_receipts
              FOR EACH ROW WHEN (NEW.action_id = 'northstar.sales:capability.fulfillment')
              EXECUTE FUNCTION public.tasks_refused_hold_at('${String(key)}');`);
        };
        const dropHolds = async () => {
          await fixture.pool.query(`
            DROP TRIGGER IF EXISTS tasks_refused_hold_post ON platform.semantic_operation_receipts;
            DROP TRIGGER IF EXISTS tasks_refused_hold_done ON platform.task_journal_steps;
            DROP FUNCTION IF EXISTS public.tasks_refused_hold_at();`);
        };
        const unknownAndBlocking = async (order: string, why: string) => {
          const [row] = await journal(order);
          assert.ok(row, `${why}: no journal`);
          assert.equal(row.refused_run, null, `${why}: recorded refused`);
          await fixture.pool.query(
            `UPDATE platform.task_journals SET touched_at = touched_at - interval '3 minutes' WHERE record_id = $1`,
            [order],
          );
          const page = await get(B.baseUrl, orderPath(order));
          assert.match(page.html, /may already be done/u, why);
          assert.doesNotMatch(shown(page.html), /was refused/u, why);
          const again = await open(B.baseUrl, order);
          assert.equal(again.token, undefined, `${why}: not blocked`);
          return row;
        };

        await t.test(
          'R1 (BATCH-249F): attempt A holds its stock posting open; Finish on a second server times out on the stock lock; A commits and dies before recording it: never refused, a new Task stays blocked, stock moves once',
          async () => {
            let A = await startErpProcess(
              databaseUrl(fixture.pool),
              'order-entry',
            );
            processes.push(A);
            const order = await draft('1');
            const stockBefore = await onHand();
            const shippedBefore = await shipReceipts();
            const holder = await fixture.pool.connect();
            try {
              await holder.query(
                'SELECT pg_advisory_lock(774493), pg_advisory_lock(774494)',
              );
              await holdShipmentPost(774493);
              // A: open, review, confirm; it stops inside the stock posting.
              const opened = await open(A.baseUrl, order);
              assert.ok(opened.token, said(opened.started.html));
              const review = await post(A.baseUrl, orderPath(order), {
                taskToken: opened.token,
                compositionAction: action,
                taskStage: 'prepare',
                ...entries,
              });
              const task = taskCookie(review);
              const confirming = post(A.baseUrl, orderPath(order), {
                taskToken: opened.token,
                compositionAction: action,
                taskStage: 'confirm',
                preparedId: hidden(review.html, 'preparedId'),
              }).catch(() => null);
              await waitForWaiters(1, "A's stock posting");
              const [held] = await journal(order);
              assert.ok(held);
              const shipRun = held.next_run;
              t.diagnostic(
                `A holds "${held.run_labels[shipRun]!}" (run ${String(shipRun)}) open`,
              );
              await fixture.pool.query(`
                CREATE TRIGGER tasks_refused_hold_done BEFORE UPDATE ON platform.task_journal_steps
                  FOR EACH ROW WHEN (NEW.run = ${String(shipRun)} AND OLD.committed_at IS NULL)
                  EXECUTE FUNCTION public.tasks_refused_hold_at('774494');`);
              // Finish on server B: the same step, the same key.
              const page = await get(B.baseUrl, orderPath(order), task);
              const finish = form(page.html, `Finish ${label}`);
              const started = Date.now();
              const answer = await post(
                B.baseUrl,
                finish.action,
                { ...finish.fields, taskStage: 'finish' },
                task,
              );
              t.diagnostic(
                `Finish on B after ${String(Date.now() - started)} ms: "${said(answer.html)}"`,
              );
              assert.ok(
                Date.now() - started >= 14_000,
                'B did not wait out the stock lock',
              );
              assert.doesNotMatch(answer.html, /: done/u);
              const [afterFinish] = await journal(order);
              assert.equal(
                afterFinish!.refused_run,
                null,
                'a lock timeout behind a live attempt was recorded refused',
              );
              assert.equal(afterFinish!.step_attempt, null);
              const blocked = await open(B.baseUrl, order);
              assert.equal(
                blocked.token,
                undefined,
                'a new Task was not blocked',
              );
              // A commits its posting, then dies before it records "done".
              await holder.query('SELECT pg_advisory_unlock(774493)');
              await waitForWaiters(1, "A's done write");
              assert.equal(await shipReceipts(), shippedBefore + 1);
              await A.kill();
              assert.equal(
                await confirming,
                null,
                'the killed process answered',
              );
              // As in ruling 4: the held boundary statement dies with its
              // process, so A never records "done".
              await holder.query(
                `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                  WHERE wait_event_type = 'Lock' AND wait_event = 'advisory' AND pid <> pg_backend_pid()`,
              );
            } finally {
              await holder.query('SELECT pg_advisory_unlock_all()');
              holder.release();
              await dropHolds();
              A = await startErpProcess(
                databaseUrl(fixture.pool),
                'order-entry',
              );
              processes.push(A);
            }
            await unknownAndBlocking(order, 'A committed after the timeout');
            assert.equal(await shipReceipts(), shippedBefore + 1);
            assert.equal(
              await onHand(),
              stockBefore - 1,
              'stock did not move exactly once',
            );
          },
        );

        await t.test(
          "R3 (BATCH-249F): the step's statement is cancelled while its stock posting is held; the server lives; the journal stays unknown and blocks",
          async () => {
            const order = await draft('1');
            const stockBefore = await onHand();
            const holder = await fixture.pool.connect();
            let answer: Awaited<ReturnType<typeof confirm>> | null = null;
            try {
              await holder.query('SELECT pg_advisory_lock(774495)');
              await holdShipmentPost(774495);
              const confirming = confirm(order);
              const [pid] = await waitForWaiters(1, 'the stock posting');
              await fixture.pool.query('SELECT pg_cancel_backend($1)', [pid]);
              answer = await confirming;
            } finally {
              await holder.query('SELECT pg_advisory_unlock_all()');
              holder.release();
              await dropHolds();
            }
            t.diagnostic(`the answer: "${said(answer.done.html)}"`);
            assert.doesNotMatch(answer.done.html, /: done/u);
            await unknownAndBlocking(order, 'cancelled during the step');
            assert.equal(await onHand(), stockBefore);
          },
        );

        await t.test(
          'F1 (BATCH-249G): the first step is in flight on server A; Finish on server B is refused before the door (permission just withdrawn); B leaves the journal; whatever A then does, the Task is never half done without its journal',
          async () => {
            const A = await startErpProcess(
              databaseUrl(fixture.pool),
              'order-entry',
            );
            processes.push(A);
            const order = await draft('1');
            const holder = await fixture.pool.connect();
            let revoked = false;
            const boundary = (phase: 'deny' | 'allow') =>
              fixture.pool.query(
                `UPDATE platform.current_policy_permission_grants
                    SET revoked_at = ${phase === 'deny' ? 'transaction_timestamp()' : 'NULL'}
                  WHERE permission_id = 'northstar.runtime:permission.semantic-operation-boundary'
                    AND revoked_at IS ${phase === 'deny' ? 'NULL' : 'NOT NULL'}`,
              );
            try {
              await holder.query('SELECT pg_advisory_lock(774496)');
              // Hold the first step's receipt (written with its business write).
              await fixture.pool.query(`
                CREATE OR REPLACE FUNCTION public.tasks_refused_hold_at() RETURNS trigger
                LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog SET lock_timeout = 0 AS $$
                BEGIN PERFORM pg_advisory_xact_lock_shared(TG_ARGV[0]::bigint); RETURN NEW; END $$;
                GRANT EXECUTE ON FUNCTION public.tasks_refused_hold_at() TO PUBLIC;
                CREATE TRIGGER tasks_refused_hold_post BEFORE INSERT ON platform.semantic_operation_receipts
                  FOR EACH ROW WHEN (NEW.action_id = '${ns}:operation.sales_order_update')
                  EXECUTE FUNCTION public.tasks_refused_hold_at('774496');`);
              const opened = await open(A.baseUrl, order);
              assert.ok(opened.token, said(opened.started.html));
              const review = await post(A.baseUrl, orderPath(order), {
                taskToken: opened.token,
                compositionAction: action,
                taskStage: 'prepare',
                ...entries,
              });
              const task = taskCookie(review);
              const confirming = post(A.baseUrl, orderPath(order), {
                taskToken: opened.token,
                compositionAction: action,
                taskStage: 'confirm',
                preparedId: hidden(review.html, 'preparedId'),
              });
              await waitForWaiters(1, "A's first step");
              const [held] = await journal(order);
              assert.ok(held);
              assert.equal(held.next_run, 0, 'A is not inside its first step');
              // Finish on B: refused at its gateway, before the first door
              // (the operation boundary is decided before any door; A is
              // past all of its decisions).
              const page = await get(B.baseUrl, orderPath(order), task);
              const finish = form(page.html, `Finish ${label}`);
              await boundary('deny');
              revoked = true;
              const answer = await post(
                B.baseUrl,
                finish.action,
                { ...finish.fields, taskStage: 'finish' },
                task,
              );
              t.diagnostic(`Finish on B: "${said(answer.html)}"`);
              assert.doesNotMatch(answer.html, /: done/u);
              assert.equal(
                (await journal(order)).length,
                1,
                'a resumed session closed the journal while A was inside its first step',
              );
              await boundary('allow');
              revoked = false;
              // A goes on. Whatever its step's outcome (the withdrawal moved
              // the policy epoch under its open write), the Task is never
              // left unfinished without its journal and the record's box.
              await holder.query('SELECT pg_advisory_unlock(774496)');
              const done = await confirming;
              const left = await journal(order);
              t.diagnostic(
                `A: "${said(done.html).slice(0, 200)}"; journals left: ${String(left.length)}; receipts: ${String(await receipts(order))}`,
              );
              if (new RegExp(`${literal(label)}: done`, 'u').test(done.html))
                assert.equal(left.length, 0);
              else if (left.length === 0)
                assert.equal(
                  await receipts(order),
                  0,
                  'half done, with no journal and no box',
                );
              else {
                await fixture.pool.query(
                  `UPDATE platform.task_journals SET touched_at = touched_at - interval '3 minutes' WHERE record_id = $1`,
                  [order],
                );
                const box = await get(B.baseUrl, orderPath(order), task);
                assert.match(box.html, dismissButton);
              }
            } finally {
              await holder.query('SELECT pg_advisory_unlock_all()');
              holder.release();
              await dropHolds();
              if (revoked) await boundary('allow');
              await A.kill();
            }
          },
        );

        await t.test(
          'R1 and question 2 (BATCH-249F, database): a second attempt at a step whose earlier attempt is unknown stores no attempt and can never be recorded refused; the restart dismisses refused journals only',
          async () => {
            const { order, token, row } = await refusedSale();
            // After a recorded refusal, a new attempt is recorded (ruling 5).
            const retry = randomUUID();
            await asPerson(
              row.principal,
              'SELECT platform.task_journal_step($1, NULL, $2, $3::jsonb, $4::uuid) AS v',
              [token, row.next_run, '{}', retry],
            );
            assert.equal((await journal(order))[0]!.step_attempt, retry);
            // A further attempt while that one's outcome is unknown: none.
            const second = randomUUID();
            await asPerson(
              row.principal,
              'SELECT platform.task_journal_step($1, NULL, $2, $3::jsonb, $4::uuid) AS v',
              [token, row.next_run, '{}', second],
            );
            assert.equal(
              (await journal(order))[0]!.step_attempt,
              null,
              'a second attempt over an unknown one was recorded',
            );
            for (const attempt of [second, retry])
              assert.equal(
                (
                  await asPerson(
                    row.principal,
                    'SELECT platform.task_journal_refused($1, NULL, $2, $3::uuid, $4) AS v',
                    [token, row.next_run, attempt, 'Refused.'],
                  )
                )[0]!.v,
                false,
                'recorded refused while an earlier attempt may commit',
              );
            assert.equal((await journal(order))[0]!.refused_run, null);
            // Refused only: an unknown journal (past the running window) is
            // not dismissed by the starter's restart.
            await fixture.pool.query(
              `UPDATE platform.task_journals SET touched_at = touched_at - interval '3 minutes' WHERE record_id = $1`,
              [order],
            );
            const dismissed = (
              await asPerson(
                row.principal,
                'SELECT platform.task_journal_dismiss($1::uuid, NULL, false, $2, true) AS v',
                [row.journal_id, 'Starter'],
              )
            )[0]!.v;
            assert.equal(
              dismissed,
              null,
              'a restart dismissed an unknown journal',
            );
            assert.equal((await journal(order)).length, 1);
          },
        );
      } finally {
        for (const running of processes) await running.kill();
      }
    });
  },
);
