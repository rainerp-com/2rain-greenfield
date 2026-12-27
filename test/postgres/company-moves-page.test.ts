// postgres-suite: postgres-792 (estimate 90 s)
/**
 * INTERCO-STOCK-1: the page, as a browser without a script gets it: from the
 * page of an item, what was typed, both sides, the yes, both documents, and
 * the way back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY as SHOP } from '../agent/agent-world.js';
import { companyMoves, RENTAL } from '../helpers/company-move-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';

const plain = (html: string) =>
  html
    .replaceAll(/<style[^]*?<\/style>|<script[^]*?<\/script>/gu, ' ')
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&#39;', "'")
    .replaceAll(/\s+/gu, ' ');
const href = (html: string, mark: string) => {
  const [tag] = new RegExp(`<a[^>]*${mark}[^>]*>`, 'u').exec(html) ?? [];
  assert.ok(tag, `no link ${mark}`);
  return /href="([^"]+)"/u.exec(tag)![1]!.replaceAll('&amp;', '&');
};

test(
  'the page: choose, read both sides, say yes, take it back',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const m = await companyMoves(w, p);
        await m.company(RENTAL, 'Rental', true);
        await m.pair(SHOP, RENTAL);
        const filter = await p.newItem();
        await p.receive(filter, [['12', '4.9']]);
        const app = await startComposedApplication({
          databaseUrl: w.databaseUrl,
          tenantSlug: w.slug,
          port: 0,
          compiledApplication: w.f.application,
        });
        const base = app.url.replace(/\/$/u, '');
        const cookie = 'northstar-demo-actor=manager';
        const get = async (path: string) => {
          const response = await fetch(base + path, { headers: { cookie } });
          return { status: response.status, html: await response.text() };
        };
        const post = async (html: string, origin = base) => {
          const form =
            /<form method="post" action="([^"]*companyMove[^"]*)">([^]*?)<\/form>/u.exec(
              html,
            );
          assert.ok(form, 'no form to say yes with');
          const fields = [
            ...form[2]!.matchAll(/name="([^"]+)" value="([^"]*)"/gu),
          ].map(([, name, value]) => [name!, value!] as [string, string]);
          const response = await fetch(
            base + form[1]!.replaceAll('&amp;', '&'),
            {
              method: 'POST',
              redirect: 'manual',
              headers: { cookie, origin },
              body: new URLSearchParams(fields),
            },
          );
          return { status: response.status, html: await response.text() };
        };
        try {
          const recordPage = async (kind: string, id: string) => {
            const surface = await w.runtime.entry.run(w.manager, async (view) =>
              (
                view.projections.surface.payload as unknown as {
                  surfaces: readonly {
                    surfaceRole: string;
                    route: { path: string };
                    surfaceId: string;
                  }[];
                }
              ).surfaces.find(
                (s) => s.surfaceId === `${w.ns}surface.${kind}_record`,
              ),
            );
            assert.ok(surface, `no page of ${kind}`);
            return get(
              `${surface.route.path.replace(/:[A-Za-z]+/u, id)}?record=${id}&legalEntityId=${SHOP}`,
            );
          };
          let review = '';
          await t.test('from the page of an item to the form', async () => {
            const item = await recordPage('item', filter);
            assert.equal(item.status, 200, plain(item.html).slice(0, 400));
            const form = await get(href(item.html, 'data-company-move'));
            assert.equal(form.status, 200);
            const words = plain(form.html);
            assert.match(words, /Move goods to another company/u);
            assert.match(form.html, /value="Part 1/u);
            assert.match(form.html, />RENTAL<\/option>/u);
          });

          await t.test('what was typed is read, or asked again', async () => {
            const typed = (more: Record<string, string>) =>
              `/?${new URLSearchParams({ companyMove: 'new', from: SHOP, to: RENTAL, fromPlace: 'Calgary warehouse', toPlace: 'Calgary warehouse', item1: 'Part 1', quantity1: '5.0', review: '1', ...more }).toString()}`;
            const unknown = await get(typed({ item1: 'Nothing like it' }));
            assert.equal(unknown.status, 409);
            assert.match(
              plain(unknown.html),
              /No product is called “Nothing like it”/u,
            );
            assert.match(unknown.html, /value="Nothing like it"/u);
            const empty = await get(typed({ quantity1: '' }));
            assert.match(plain(empty.html), /Line 1 has no quantity/u);
            const much = await get(typed({ quantity1: '50' }));
            assert.equal(much.status, 409);
            assert.match(
              plain(much.html),
              /Nothing was moved in either company/u,
            );
            const shown = await get(typed({}));
            assert.equal(shown.status, 200, plain(shown.html).slice(0, 600));
            const words = plain(shown.html);
            assert.match(words, /leave DEFAULT and come to RENTAL/u);
            assert.match(words, /Cost: CAD 24\.50 , the same in both/u);
            assert.match(
              words,
              /the difference stays in DEFAULT and is a cost there/u,
            );
            assert.equal(
              [...shown.html.matchAll(/data-company-move-entry/gu)].length,
              2,
            );
            review = shown.html;
          });

          let moved = '';
          await t.test('the yes, from this site only, and once', async () => {
            const strange = await post(review, 'https://elsewhere.example');
            assert.equal(strange.status, 400);
            assert.deepEqual(await m.book(RENTAL, filter), [0, 0]);
            const done = await post(review);
            assert.equal(done.status, 200, plain(done.html).slice(0, 600));
            assert.match(plain(done.html), /Done in both companies/u);
            const again = await post(review);
            assert.equal(again.status, 200);
            assert.deepEqual(await m.book(RENTAL, filter), [5, 2450]);
            moved = done.html;
          });

          await t.test('each document names the other side', async () => {
            const documents = [
              ...moved.matchAll(
                /data-company-move-half="(from|to)">[^<]*<a href="([^"]+)"/gu,
              ),
            ];
            assert.equal(documents.length, 2);
            for (const [, side, link] of documents) {
              const page = await get(link!.replaceAll('&amp;', '&'));
              assert.equal(page.status, 200);
              assert.match(
                plain(page.html),
                side === 'from'
                  ? /These goods left in a move to RENTAL/u
                  : /These goods came in a move from DEFAULT/u,
              );
              assert.match(
                plain(page.html),
                /It was booked on .* as journal entry/u,
              );
            }
          });

          await t.test('taken back from its own page', async () => {
            const undo = await get(href(moved, 'data-company-move-undo'));
            assert.match(plain(undo.html), /This takes a move back/u);
            const back = await post(undo.html);
            assert.equal(back.status, 200, plain(back.html).slice(0, 600));
            assert.deepEqual(await m.book(SHOP, filter), [12, 5880]);
            assert.deepEqual(await m.book(RENTAL, filter), [0, 0]);
            const list = await get('/?companyMove=new');
            assert.match(
              plain(list.html),
              /DEFAULT to RENTAL, .*\(taken back\)/u,
            );
          });

          await t.test('who holds one company gets no form', async () => {
            await m.onlyIn(SHOP, async () => {
              const page = await get('/?companyMove=new');
              assert.equal(page.status, 403);
              assert.doesNotMatch(page.html, /RENTAL/u);
            });
          });
        } finally {
          await app.close();
        }
      },
      true,
      'purchases',
    ),
);
