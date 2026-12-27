// postgres-suite: postgres-793 (estimate 120 s)
/**
 * INTERCO-STOCK-1 behind a company's own button, on a record type no line of
 * the program knows: a pottery notes who lends clay to whom, and puts "Send the
 * clay over" on that page in Customize. The general form asks, the general
 * review shows both companies, one yes moves the goods, and the button on the
 * stock document takes them back. 12 bags at 4.90 are 58.80; 5 of them 24.50.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { PoolClient } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { COMPANY as SHOP } from '../agent/agent-world.js';
import {
  billPriceApplication,
  billPriceDesign,
} from '../helpers/bill-price-design.js';
import { withBillPrice } from '../helpers/bill-price-world.js';
import { companyMoves, RENTAL } from '../helpers/company-move-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { changed, type Json } from '../helpers/part-for-record-designs.js';

const N = 'northstar.app:';
const LOANS = 'custom_clay_loans';

/** The pottery's design, and what its two buttons are called in it. */
function pottery() {
  let design: Json = changed(billPriceDesign(), {
    kind: 'addRecordType',
    label: 'Clay loans',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  });
  const put = (surface: string, kind: string, words: object) => {
    const options = allPopupOptions(design as unknown as LayoutDefinition);
    const option = options.find(
      (one) =>
        one.surface === `${N}surface.${surface}` && one.engine?.kind === kind,
    );
    assert.ok(option, `${kind} cannot be put on ${surface}`);
    const made = popupCommand([option], {
      option: popupOptionId(option),
      inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
      ...words,
    });
    design = changed(design, made);
    return made.actionId;
  };
  const send = put(`${LOANS}_detail`, 'moveToCompany', {
    label: 'Send the clay over',
    yes: 'Send it',
  });
  const back = put('inventory_transaction_detail', 'takeMoveBack', {
    label: 'Bring it back',
  });
  return { application: billPriceApplication(design), send, back };
}

const plain = (html: string) =>
  html
    .replaceAll(/<style[^]*?<\/style>|<script[^]*?<\/script>/gu, ' ')
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&#39;', "'")
    .replaceAll(/\s+/gu, ' ');

test(
  'a pottery sends clay to its other company by a button of its own',
  { timeout: 600_000 },
  async (t) => {
    const { application, send, back } = pottery();
    await withBillPrice(
      'company-moves-step',
      async (w) => {
        const [tenant, environment] = w.keys;
        const who = await w.runtime.entry.run(
          w.manager,
          async (view) => view.principalId,
        );
        const scoped = async <R>(run: (db: PoolClient) => Promise<R>) => {
          const db = await w.pool.connect();
          try {
            await db.query('BEGIN');
            await db.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [tenant, environment, who],
            );
            const answer = await run(db);
            await db.query('COMMIT');
            return answer;
          } catch (error) {
            await db.query('ROLLBACK');
            throw error;
          } finally {
            db.release();
          }
        };
        const m = await companyMoves(
          { ...w, ns: N } as never,
          { scoped, supplier: await w.supplier('Mover') } as never,
        );
        await m.company(RENTAL, 'Rental', true);
        await m.pair(SHOP, RENTAL);
        const clay = await w.item('CLAY');
        await w.lot(clay, '12', '4.9');
        const loan = await w.create(
          LOANS,
          { name: 'For the summer course' },
          {},
        );
        const app = await startComposedApplication({
          databaseUrl: w.databaseUrl,
          tenantSlug: 'company-moves-step',
          port: 0,
          compiledApplication: application.compiled as never,
          seedProfile: 'blank',
        });
        const cookie = { cookie: 'northstar-demo-actor=manager' };
        const http = engineHttp(app.baseUrl, cookie);
        const pageOf = (type: string, record: string, company: string) =>
          `/?${new URLSearchParams({
            surface: `${N}surface.${type}_detail`,
            record,
            [`${N}parameter.${type}_get_legal_entity_scope`]: company,
          }).toString()}`;
        const get = async (path: string) =>
          (await fetch(new URL(path, app.baseUrl), { headers: cookie })).text();
        const loans = pageOf(LOANS, loan, SHOP);
        const typed = {
          from: SHOP,
          fromPlace: w.location,
          to: RENTAL,
          toPlace: w.location,
          'goods.0.item': clay,
          'goods.0.quantity': '5.0',
          'goods.0.number': '',
        };
        try {
          await t.test(
            'its page has the button, by its own words',
            async () => {
              assert.match(plain(await get(loans)), /Send the clay over/u);
            },
          );

          await t.test(
            'the general form asks, with names to choose',
            async () => {
              const { status, html } = await http.open(loans, send);
              assert.equal(status, 200, plain(html).slice(0, 600));
              assert.match(html, /<h1>Send the clay over<\/h1>/u);
              // It starts from the company of the loan; both companies are there.
              assert.match(
                html,
                new RegExp(`<option value="${SHOP}" selected>DEFAULT`, 'u'),
              );
              assert.match(
                html,
                new RegExp(`<option value="${RENTAL}">RENTAL`, 'u'),
              );
              assert.match(html, new RegExp(`<option value="${clay}">`, 'u'));
              const empty = await http.review(loans, send, {
                ...typed,
                'goods.0.quantity': '',
              });
              assert.match(plain(empty.html), /Fill in “Quantity, line 1”/u);
              const much = await http.review(loans, send, {
                ...typed,
                'goods.0.quantity': '50',
              });
              assert.equal(much.status, 422);
              assert.match(
                plain(much.html),
                /fewer of them than you want to move.*Nothing was moved in either company/u,
              );
            },
          );

          let documents: string[] = [];
          let sent: Record<string, string> = {};
          await t.test(
            'one review of both companies, one yes, once',
            async () => {
              const { status, html } = await http.review(loans, send, typed);
              const words = plain(html);
              assert.equal(status, 200, words.slice(0, 900));
              // What it is and does, in the platform's own words.
              assert.match(words, /It moves stock\./u);
              assert.match(words, /From DEFAULT to RENTAL/u);
              assert.match(words, /5 EA/u);
              assert.match(words, /What is booked in DEFAULT .*24\.50/u);
              assert.match(words, /What is booked in RENTAL .*24\.50/u);
              assert.match(words, /Cost, the same in both CAD 24\.50/u);
              assert.match(words, /the difference stays in DEFAULT/u);
              const form = engineForm(html, 'review');
              const strange = await http.post(
                loans,
                form,
                'https://elsewhere.example',
              );
              assert.ok(strange.status >= 400);
              // What was typed belongs to the yes.
              const other = await http.post(loans, {
                ...form,
                'ask:goods.0.quantity': '6',
              });
              assert.equal(other.status, 409, plain(other.html).slice(0, 400));
              assert.deepEqual(await m.book(RENTAL, clay), [0, 0]);
              const done = await http.post(loans, form);
              assert.equal(done.status, 200, plain(done.html).slice(0, 900));
              assert.match(
                plain(done.html),
                /The goods left DEFAULT and came to RENTAL\. Cost: CAD 24\.50/u,
              );
              // Both documents open, each in its own company.
              const links = [
                ...(
                  /<ul data-step-made>(.*?)<\/ul>/su.exec(done.html)?.[1] ?? ''
                ).matchAll(/href="([^"]+)"/gu),
              ].map(([, href]) => href!.replaceAll('&amp;', '&'));
              assert.equal(links.length, 2);
              for (const [at, company] of [SHOP, RENTAL].entries()) {
                assert.ok(links[at]!.includes(company), links[at]);
                const shown = await fetch(new URL(links[at]!, app.baseUrl), {
                  headers: cookie,
                });
                assert.equal(shown.status, 200);
              }
              // The answer was lost: the same form says what it did.
              sent = form;
              const again = await http.post(loans, form);
              assert.match(
                plain(again.html),
                /The goods left DEFAULT and came/u,
              );
              assert.deepEqual(await m.book(SHOP, clay), [7, 3430]);
              assert.deepEqual(await m.book(RENTAL, clay), [5, 2450]);
              assert.equal(await m.owed(SHOP, RENTAL), 2450);
              assert.equal(await m.owes(RENTAL, SHOP), 2450);
              documents = (
                await w.pool.query<{ a: string; b: string }>(
                  'SELECT from_transaction_id AS a,to_transaction_id AS b FROM platform.stock_company_moves',
                )
              ).rows.flatMap(({ a, b }) => [a, b]);
              assert.equal(documents.length, 2);
            },
          );

          await t.test('who holds one company has no button', async () => {
            await m.onlyIn(SHOP, async () => {
              assert.doesNotMatch(await get(loans), /Send the clay over/u);
              const { status, html } = await http.review(loans, send, typed);
              assert.equal(status, 403);
              assert.doesNotMatch(html, /RENTAL|24\.50/u);
              const half = pageOf('inventory_transaction', documents[0]!, SHOP);
              assert.doesNotMatch(await get(half), /Bring it back/u);
              // The form this person sent before: that it went, and no more.
              const told = await http.post(loans, sent);
              assert.match(
                plain(told.html),
                /The goods were moved in both companies\. What was moved cannot be shown/u,
              );
              assert.doesNotMatch(told.html, /RENTAL|24\.50/u);
            });
          });

          await t.test('taken back from the stock document, once', async () => {
            const half = pageOf('inventory_transaction', documents[0]!, SHOP);
            assert.match(plain(await get(half)), /Bring it back/u);
            const seen = await http.open(half, back);
            assert.match(
              plain(seen.html),
              /the goods leave RENTAL and are in DEFAULT again/u,
            );
            const form = engineForm(seen.html, 'review');
            const done = await http.post(half, form);
            assert.match(
              plain(done.html),
              /The move was taken back/u,
              plain(done.html).slice(0, 900),
            );
            await http.post(half, form);
            assert.deepEqual(await m.book(SHOP, clay), [12, 5880]);
            assert.deepEqual(await m.book(RENTAL, clay), [0, 0]);
            assert.equal(await m.owed(SHOP, RENTAL), 0);
            assert.doesNotMatch(await get(half), /Bring it back/u);
          });

          const eight = { ...typed, 'goods.0.quantity': '8' };
          await t.test(
            'one form pressed twice at once: both say that the 8 went, and 8 went',
            async () => {
              // 4 stay: the later press finds too few for a second time.
              const { html } = await http.review(loans, send, eight);
              const form = engineForm(html, 'review');
              for (const { html: said } of await Promise.all([
                http.post(loans, form),
                http.post(loans, form),
              ])) {
                assert.match(
                  plain(said),
                  /The goods left DEFAULT and came to RENTAL\. Cost: CAD 39\.20/u,
                  plain(said).slice(0, 900),
                );
                assert.doesNotMatch(plain(said), /Nothing was moved/u);
              }
              assert.deepEqual(await m.book(SHOP, clay), [4, 1960]);
              assert.deepEqual(await m.book(RENTAL, clay), [8, 3920]);
            },
          );

          await t.test(
            'a wait that runs out is not known yet: the same yes again, moved once',
            { timeout: 120_000 },
            async () => {
              const two = { ...typed, 'goods.0.quantity': '2' };
              const { html } = await http.review(loans, send, two);
              const form = engineForm(html, 'review');
              // The rental company's books are held, as a month close does.
              const close = await w.pool.connect();
              try {
                await close.query('BEGIN');
                await close.query(
                  'SELECT FROM platform.ledger_companies WHERE company_id=$1 FOR UPDATE',
                  [RENTAL],
                );
                const [first, second] = await Promise.all([
                  http.post(loans, form),
                  http.post(loans, form),
                ]);
                for (const { status, html: said } of [first, second]) {
                  assert.equal(status, 409, plain(said).slice(0, 600));
                  assert.match(
                    plain(said),
                    /not known yet whether this was done/u,
                  );
                  assert.doesNotMatch(
                    plain(said),
                    /Nothing was moved|nothing was done/u,
                  );
                  // The very same yes, never a new one.
                  assert.equal(
                    engineForm(said, 'same-yes').stepKey,
                    form.stepKey,
                  );
                }
                assert.deepEqual(await m.book(SHOP, clay), [4, 1960]);
              } finally {
                await close.query('ROLLBACK');
                close.release();
              }
              for (let turn = 0; turn < 2; turn += 1)
                assert.match(
                  plain((await http.post(loans, form)).html),
                  /The goods left DEFAULT and came to RENTAL/u,
                );
              assert.deepEqual(await m.book(SHOP, clay), [2, 980]);
            },
          );
        } finally {
          await app.close();
        }
      },
      application as never,
    );
  },
);
