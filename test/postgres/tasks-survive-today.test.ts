// postgres-suite: postgres-sales
import assert from 'node:assert/strict';
import test from 'node:test';

import type { Pool } from 'pg';

import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { startErpProcess, type ErpProcess } from '../helpers/erp-process.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

// TASKS-SURVIVE-DESIGN-1, part 1: what a person meets TODAY when a
// confirmation page or a Task outlives the server process that drew it. The
// in-process application of the order-entry fixture is process A; B is a
// second server process (its own Node process, `startErpProcess`) on the
// same database; a restart is SIGKILL and a fresh process. Every case
// asserts the refusal the person sees and the stored rows, with amounts.
// These assertions describe today's defect: when the design lands, the
// cross-process and restart cases flip to "confirmed once" and this file
// changes with it (the record says which assertion moves).

const ns = 'northstar.app';
type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];

async function post(base: string, path: string, form: Record<string, string>) {
  const response = await fetch(new URL(path, base), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
    redirect: 'manual',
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
/** The hidden fields and action of the first POST form whose button says `button`. */
function form(html: string, button: string) {
  for (const match of html.matchAll(
    /<form[^>]*method="post"[^>]*action="([^"]*)"[^>]*>([\s\S]*?)<\/form>/gu,
  )) {
    if (!new RegExp(`<button[^>]*>${button}</button>`, 'u').test(match[2]!))
      continue;
    const fields: Record<string, string> = {};
    for (const input of match[2]!.matchAll(
      /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
    ))
      fields[decode(input[1]!)] = decode(input[2]!);
    return { action: decode(match[1]!), fields };
  }
  assert.fail(`no form with a "${button}" button`);
}
function hidden(html: string, name: string): string {
  const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(
    html,
  )?.[1];
  assert.ok(value, `no ${name}: ${html.slice(-1500)}`);
  return value;
}
/** What the page says to the person: its alert and status sentences, as text. */
function said(html: string): string {
  const alerts = [
    ...html.matchAll(
      /<(?:p|div|section)[^>]*role="(?:alert|status)"[^>]*>([\s\S]*?)<\/(?:p|div|section)>/gu,
    ),
  ]
    .map((m) =>
      m[1]!
        .replace(/<[^>]+>/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join(' | ');
  if (alerts) return alerts;
  // A page with no alert: its visible words, without styles and scripts.
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 300);
}
/** Exact decimals as units of 10^-18. */
function units(value: unknown): bigint {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(String(value));
  assert.ok(match, `not an exact decimal: ${String(value)}`);
  const magnitude = BigInt(`${match[2]!}${(match[3] ?? '').padEnd(18, '0')}`);
  return match[1] ? -magnitude : magnitude;
}

async function stored(
  fixture: Fixture,
  local: string,
  columns: Record<string, string>,
  scoped = true,
) {
  const target = await governedStorageTarget();
  const entity = target.entities.find(
    (value) => value.entityId === `${ns}:entity.${local}`,
  )!;
  const column = (name: string) =>
    name.startsWith('relation.')
      ? target.relations.find((value) => value.relationId === `${ns}:${name}`)!
          .relationColumn.physicalName
      : name === 'lifecycle'
        ? fulfillmentColumn(
            entity,
            `derived_state_field.machine.${local}_lifecycle`,
          )
        : name === 'revision' || name === 'archived_at'
          ? name
          : fulfillmentColumn(entity, `${local}_${name}`);
  const selected = Object.entries(columns)
    .map(([alias, name]) => `"${column(name)}"::text AS "${alias}"`)
    .join(', ');
  return (
    await fixture.pool.query<Record<string, string | null>>(
      `SELECT record_id::text AS record_id, ${selected}
         FROM ${fulfillmentTable(entity)}
        WHERE tenant_id = $1 AND environment_id = $2
          ${scoped ? `AND ${entity.legalEntity!.column} = $3 AND archived_at IS NULL` : 'AND $3::text IS NOT NULL'}`,
      [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
        fixture.scope,
      ],
    )
  ).rows;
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
  'TASKS-SURVIVE-DESIGN-1 today: a confirmation page and a Task do not survive a second process or a restart; nothing posts twice; a Task killed between writes leaves its committed steps and cannot be resumed',
  { timeout: 1_500_000 },
  async (t) => {
    await withOrderEntryFixture(async (fixture) => {
      const url = databaseUrl(fixture.pool);
      const A = fixture.app.baseUrl;
      const processes: ErpProcess[] = [];
      const start = async () => {
        const started = await startErpProcess(url, 'order-entry');
        processes.push(started);
        return started;
      };
      try {
        let B = await start();
        const party = async (name: string) =>
          (
            await fixture.create(
              'party',
              { number: name.toUpperCase().replace(/\W/gu, '-'), name },
              {},
              false,
            )
          ).recordId;
        const partyPath = (recordId: string) =>
          `/?surface=${encodeURIComponent(`${ns}:surface.party_detail`)}&record=${recordId}`;
        const partyRow = async (recordId: string) =>
          (
            await stored(
              fixture,
              'party',
              { revision: 'revision', archived: 'archived_at' },
              false,
            )
          ).find((row) => row.record_id === recordId)!;
        /** Open the record on `base`, press Archive there: the confirmation page. */
        const reviewArchive = async (base: string, recordId: string) => {
          const page = await (
            await fetch(new URL(partyPath(recordId), base))
          ).text();
          const archive = form(page, 'Archive');
          const review = await post(base, archive.action, archive.fields);
          assert.match(review.html, /<h1>Confirm Archive<\/h1>/u);
          return form(review.html, 'Confirm Archive');
        };

        /** The refusal a page from another process meets: it says so, keeps what was typed. */
        const expired = (
          answer: { status: number; html: string },
          sent: Record<string, string>,
        ) => {
          assert.equal(answer.status, 409);
          assert.doesNotMatch(answer.html, /Archive complete/u);
          assert.match(answer.html, /This review has expired/u);
          // Not the false sentence: nothing changed after the preview.
          assert.doesNotMatch(answer.html, /Confirmation expired/u);
          const again = form(answer.html, 'Review again');
          const typed = Object.fromEntries(
            Object.entries(sent).filter(([key]) => key !== 'confirmationGrant'),
          );
          assert.deepEqual(again.fields, typed, 'a typed value was dropped');
          return again;
        };

        await t.test(
          'a. a confirmation page reviewed on A is refused on B, and after a restart, as an expired review; Review again keeps what was typed; nothing is written until it is confirmed again',
          async () => {
            const across = await party('Across processes');
            const confirm = await reviewArchive(A, across);
            assert.ok(confirm.fields.confirmationGrant);
            const onB = await post(B.baseUrl, confirm.action, confirm.fields);
            const again = expired(onB, confirm.fields);
            t.diagnostic(
              `a1 reviewed on A, confirmed on B: HTTP ${String(onB.status)} "${said(onB.html)}"`,
            );
            assert.deepEqual(await partyRow(across), {
              record_id: across,
              revision: '1',
              archived: null,
            });
            // Review again on B: a fresh review there, confirmed once.
            const review = await post(B.baseUrl, again.action, again.fields);
            assert.match(review.html, /<h1>Confirm Archive<\/h1>/u);
            const onBAgain = await post(
              B.baseUrl,
              again.action,
              form(review.html, 'Confirm Archive').fields,
            );
            assert.match(onBAgain.html, /Archive complete/u);
            assert.equal((await partyRow(across)).revision, '2');
            // The first page, confirmed where it was drawn, is answered by
            // the receipt of the same request: no second write.
            const onA = await post(A, confirm.action, confirm.fields);
            t.diagnostic(
              `a1 the first page confirmed on A afterwards: HTTP ${String(onA.status)} "${said(onA.html)}"`,
            );
            assert.equal((await partyRow(across)).revision, '2');

            const restart = await party('Across a restart');
            const before = await reviewArchive(B.baseUrl, restart);
            await B.kill();
            B = await start();
            const afterRestart = await post(
              B.baseUrl,
              before.action,
              before.fields,
            );
            expired(afterRestart, before.fields);
            t.diagnostic(
              `a2 reviewed, restarted, confirmed: HTTP ${String(afterRestart.status)} "${said(afterRestart.html)}"`,
            );
            assert.deepEqual(await partyRow(restart), {
              record_id: restart,
              revision: '1',
              archived: null,
            });
          },
        );

        await t.test(
          'b. a confirm committed whose answer is lost: pressed again on the same process it replays; after a restart it is an expired review, and Review again writes nothing more; one write',
          async () => {
            const lost = await party('Answer lost');
            const confirm = await reviewArchive(B.baseUrl, lost);
            const first = await post(B.baseUrl, confirm.action, confirm.fields);
            assert.match(first.html, /Archive complete/u);
            const replay = await post(
              B.baseUrl,
              confirm.action,
              confirm.fields,
            );
            assert.match(replay.html, /Archive complete/u);
            assert.equal((await partyRow(lost)).revision, '2');
            // The answer was lost: the process died after the commit.
            await B.kill();
            B = await start();
            const again = await post(B.baseUrl, confirm.action, confirm.fields);
            const reviewAgain = expired(again, confirm.fields);
            t.diagnostic(
              `b re-pressed after restart: HTTP ${String(again.status)} "${said(again.html)}"`,
            );
            // Review again, and confirm whatever it offers: the request key
            // is the one that committed, so no second write can follow.
            const review = await post(
              B.baseUrl,
              reviewAgain.action,
              reviewAgain.fields,
            );
            const offered = /<button[^>]*>Confirm Archive<\/button>/u.test(
              review.html,
            )
              ? await post(
                  B.baseUrl,
                  reviewAgain.action,
                  form(review.html, 'Confirm Archive').fields,
                )
              : review;
            t.diagnostic(
              `b reviewed again and confirmed: HTTP ${String(offered.status)} "${said(offered.html)}"`,
            );
            const page = await (
              await fetch(new URL(partyPath(lost), B.baseUrl))
            ).text();
            assert.doesNotMatch(page, /<button[^>]*>Archive<\/button>/u);
            const row = await partyRow(lost);
            assert.equal(row.revision, '2');
            assert.ok(row.archived);
          },
        );

        // ---- Tasks: the counter sale, five writes behind one Confirm ----
        const input = (local: string) => `${ns}:input.${local}`;
        const action = `${ns}:action.counter_sale_paid`;
        const shipTo = {
          ship_to_name: 'Picked up at the counter',
          ship_to_street: '100 Industrial Way',
          ship_to_city: 'Calgary',
          ship_to_region: 'AB',
          ship_to_postal_code: 'T2P 0A1',
          ship_to_country: 'Canada',
        };
        const draft = async (quantity: string) => {
          const order = await fixture.create('sales_order', {
            customer_party_id: fixture.customer,
            order_date: new Date().toISOString(),
            requested_date: null,
            currency: 'CAD',
            notes: null,
            ...shipTo,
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
          [input('counter_reference')]: 'CHQ-7',
        };
        const open = async (base: string, order: string) => {
          const started = await post(base, orderPath(order), {
            compositionAction: action,
          });
          return {
            started,
            token: /name="taskToken" value="([^"]+)"/u.exec(started.html)?.[1],
          };
        };
        const prepare = (base: string, order: string, token: string) =>
          post(base, orderPath(order), {
            taskToken: token,
            compositionAction: action,
            taskStage: 'prepare',
            ...entries,
          });
        /** Every row the counter sale writes for one order, with amounts. */
        const books = async (order: string) => {
          const state = (
            await stored(fixture, 'sales_order', { state: 'lifecycle' })
          ).find((row) => row.record_id === order)?.state;
          const lines = (
            await stored(fixture, 'sales_order_line', {
              order: 'relation.sales_order_line_order',
            })
          )
            .filter((row) => row.order === order)
            .map((row) => row.record_id);
          const reserved = (
            await stored(fixture, 'reservation', {
              line: 'relation.reservation_order_line',
              quantity: 'quantity',
            })
          ).filter((row) => lines.includes(row.line!));
          const shipped = (
            await stored(fixture, 'shipment', {
              order: 'relation.shipment_order',
              state: 'state',
            })
          ).filter((row) => row.order === order);
          const invoiced = (
            await stored(fixture, 'customer_invoice', {
              order: 'relation.customer_invoice_order',
              total: 'total',
              balance: 'balance',
            })
          ).filter((row) => row.order === order);
          const paid = (
            await stored(fixture, 'customer_payment', {
              invoice: 'relation.customer_payment_invoice',
              amount: 'amount',
            })
          ).filter((row) =>
            invoiced.some((invoice) => invoice.record_id === row.invoice),
          );
          return {
            state: state?.replace(`${ns}:state.`, ''),
            reserved: reserved.map((row) => units(row.quantity)),
            shipments: shipped.length,
            invoices: invoiced.map((row) => [
              units(row.total),
              units(row.balance),
            ]),
            payments: paid.map((row) => units(row.amount)),
          };
        };
        const onHand = async () =>
          (
            await stored(fixture, 'posted_stock_balance', {
              item: 'item_id',
              location: 'location_id',
              quantity: 'posted_quantity',
            })
          )
            .filter(
              (row) =>
                row.item === fixture.item && row.location === fixture.location,
            )
            .reduce((total, row) => total + units(row.quantity), 0n);

        await t.test(
          'a. a Task opened on A is unavailable on B, and after a restart; nothing is written',
          async () => {
            const order = await draft('1');
            const onA = await open(A, order);
            assert.ok(onA.token, onA.started.html.slice(-1500));
            const onB = await prepare(B.baseUrl, order, onA.token);
            assert.match(onB.html, /Task unavailable/u);
            t.diagnostic(
              `Task opened on A, continued on B: "${said(onB.html)}"`,
            );
            const second = await open(B.baseUrl, order);
            assert.ok(second.token);
            await B.kill();
            B = await start();
            const restarted = await prepare(B.baseUrl, order, second.token);
            assert.match(restarted.html, /Task unavailable/u);
            t.diagnostic(
              `Task opened, restarted, continued: "${said(restarted.html)}"`,
            );
            assert.deepEqual(await books(order), {
              state: 'sales_order_draft',
              reserved: [],
              shipments: 0,
              invoices: [],
              payments: [],
            });
          },
        );

        await t.test(
          'b. a Task whose answer is lost after every write committed: pressed again after a restart it is unavailable; opened again it is not offered; one sale',
          async () => {
            const order = await draft('2');
            const stock = await onHand();
            const opened = await open(B.baseUrl, order);
            const review = await prepare(B.baseUrl, order, opened.token!);
            const confirm = {
              taskToken: opened.token!,
              compositionAction: action,
              taskStage: 'confirm',
              preparedId: hidden(review.html, 'preparedId'),
            };
            const done = await post(B.baseUrl, orderPath(order), confirm);
            assert.match(done.html, /Counter sale: take payment: done/u);
            await B.kill();
            B = await start();
            const again = await post(B.baseUrl, orderPath(order), confirm);
            assert.match(again.html, /Task unavailable/u);
            const reopened = await open(B.baseUrl, order);
            t.diagnostic(
              `sale committed, answer lost, pressed again: "${said(again.html)}"; opened again: HTTP ${String(reopened.started.status)} "${said(reopened.started.html)}"`,
            );
            // If the sale were ever offered again, the person would press
            // through it: drive it, and judge the books, not the offer.
            if (reopened.token) {
              const second = await prepare(B.baseUrl, order, reopened.token);
              const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
                second.html,
              )?.[1];
              if (preparedId)
                await post(B.baseUrl, orderPath(order), {
                  taskToken: reopened.token,
                  compositionAction: action,
                  taskStage: 'confirm',
                  preparedId,
                });
            }
            assert.deepEqual(
              await books(order),
              {
                state: 'sales_order_released',
                reserved: [units('2')],
                shipments: 1,
                invoices: [[units('25'), 0n]],
                payments: [units('25')],
              },
              'a second counter sale was posted for one order',
            );
            assert.equal(
              await onHand(),
              stock - units('2'),
              'a second counter sale moved stock',
            );
            assert.equal(
              reopened.token,
              undefined,
              'a committed counter sale was offered again',
            );
          },
        );

        await t.test(
          'c. a Task killed between two writes: the steps before stay committed, the rest never ran, and the person cannot finish it with the same Task',
          async () => {
            const order = await draft('3');
            const stock = await onHand();
            const target = await governedStorageTarget();
            const shipment = target.entities.find(
              (value) => value.entityId === `${ns}:entity.shipment`,
            )!;
            // Hold the shipment write: the Task's third write waits on a lock
            // the test holds, so the process is killed exactly between writes.
            await fixture.pool.query(`
              CREATE FUNCTION public.tasks_survive_hold() RETURNS trigger
              LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
              BEGIN PERFORM pg_advisory_xact_lock_shared(774411); RETURN NEW; END $$;
              GRANT EXECUTE ON FUNCTION public.tasks_survive_hold() TO PUBLIC;
              CREATE TRIGGER tasks_survive_hold BEFORE INSERT ON ${fulfillmentTable(shipment)}
                FOR EACH ROW EXECUTE FUNCTION public.tasks_survive_hold();`);
            const holder = await fixture.pool.connect();
            try {
              await holder.query('SELECT pg_advisory_lock(774411)');
              const opened = await open(B.baseUrl, order);
              const review = await prepare(B.baseUrl, order, opened.token!);
              const confirming = post(B.baseUrl, orderPath(order), {
                taskToken: opened.token!,
                compositionAction: action,
                taskStage: 'confirm',
                preparedId: hidden(review.html, 'preparedId'),
              }).catch((error: unknown) => ({
                status: 0,
                html: String(error),
              }));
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
              assert.equal(
                waiting,
                1,
                'the Task never reached its shipment write',
              );
              await B.kill();
              const lost = await confirming;
              assert.equal(lost.status, 0, 'the killed process answered');
            } finally {
              await holder.query('SELECT pg_advisory_unlock(774411)');
              holder.release();
              await fixture.pool.query(
                `DROP TRIGGER tasks_survive_hold ON ${fulfillmentTable(shipment)};
                 DROP FUNCTION public.tasks_survive_hold();`,
              );
            }
            const half = await books(order);
            t.diagnostic(
              `killed before the shipment: ${JSON.stringify(half, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v))}`,
            );
            // Confirmed and reserved; never shipped, invoiced or paid.
            assert.deepEqual(half, {
              state: 'sales_order_released',
              reserved: [units('3')],
              shipments: 0,
              invoices: [],
              payments: [],
            });
            assert.equal(await onHand(), stock);
            B = await start();
            const reopened = await open(B.baseUrl, order);
            t.diagnostic(
              `the person opens the sale again: HTTP ${String(reopened.started.status)} "${said(reopened.started.html)}"`,
            );
            assert.equal(
              reopened.token,
              undefined,
              'the half-done counter sale was offered again',
            );
            // Still exactly the committed half after the second attempt.
            assert.deepEqual(await books(order), half);
          },
        );
      } finally {
        for (const running of processes) await running.kill();
      }
    });
  },
);
