// postgres-suite: postgres-913 (estimate 150 s)
/**
 * PARTS-2-JOIN-1: the five slices at once, on a type and a part that no code names.
 * Two own companies, the shop and the rental company, beside another customer in the
 * same database: one begins to lend, then the other; goods go over by a button that is
 * of the part; an item is followed by batch in one of them alone; somebody presses in
 * the very second of the ending; what is open is finished, goods are taken back, and
 * it begins again. 5 pieces of glaze for 16.00, all invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import { TOGETHER_SOURCE } from '../../packages/canonical-model/src/together-sources.js';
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
import {
  HUT,
  RENTAL,
  shippedMoves,
  VAN,
} from '../helpers/company-move-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { followedApart } from '../helpers/followed-apart.js';
import { numbersIn } from '../helpers/followed-world.js';
import { changed, type Json } from '../helpers/part-for-record-designs.js';
import { LENDING, lendingPart } from '../helpers/part-press-world.js';
import { allOf } from '../helpers/part-reads-world.js';
import { booksReportUrl } from '../helpers/source-report-designs.js';
import {
  PLACES,
  placesField,
  placesType,
  togetherReport,
} from '../helpers/together-designs.js';

const N = 'northstar.app:';
const LOANS = 'custom_kite_loan';
const entity = `${N}entity.${LOANS}`;
const CREATE = `${N}operation.${LOANS}_create`;
const BACK = `${N}operation.${LOANS}_action_take_back`;
const AWAY = /This belongs to “Lending”, which this company does not have\./u;
const ENDING =
  /“Lending” is ending: nothing new begins\. What is open can still be finished\./u;
/** Of a company that was chosen on the form: "this company" would be the wrong one. */
const CHOSEN =
  /A company you chose does not have what this belongs to, or is ending it\. Nothing was done\./u;
const BOTH = togetherReport([placesType()], 'income_together', {
  label: 'Our result',
});

/** What a company put together itself: its loans, two buttons and a report. */
function kites() {
  let design: Json = billPriceDesign();
  for (const patch of [
    {
      kind: 'addRecordType',
      label: 'Kite loan',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity,
      initial: 'Out',
      states: ['Out', 'Back'].map((label) => ({ label, role: 'inProgress' })),
      transitions: [{ label: 'Take back', from: 'Out', to: 'Back' }],
    },
    placesType(),
    BOTH,
  ])
    design = changed(design, patch as never);
  const put = (surface: string, kind: string, words: object) => {
    const option = allPopupOptions(design as unknown as LayoutDefinition).find(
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
    label: 'Send the glaze over',
    yes: 'Send it',
  });
  const home = put('inventory_transaction_detail', 'takeMoveBack', {
    label: 'Bring it back',
  });
  return { application: billPriceApplication(design), send, home };
}

const plain = (html: string) =>
  html
    .replaceAll(/<style[^]*?<\/style>|<script[^]*?<\/script>/gu, ' ')
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&#39;', "'")
    .replaceAll(/\s+/gu, ' ');
const said = (done: Promise<unknown>) =>
  done.then(
    () => 'saved',
    (error: Error) => error.message,
  );

test(
  'a part begins, works, ends and begins again, over two own companies',
  { timeout: 900_000 },
  async (t) => {
    const { application, send, home } = kites();
    await withBillPrice(
      'part-together',
      async (w) => {
        const { pool } = w;
        const { m, scope } = await shippedMoves(w);
        const at = { tenantId: scope.t, environmentId: scope.e };
        await m.company(RENTAL, 'Rental', true);
        await m.company(HUT, 'Hut', true);
        await m.pair(SHOP, RENTAL);
        // Where the accounts of each stand in the report over several companies.
        for (const company of [SHOP, RENTAL, HUT])
          await w.world.invoke(`${PLACES}_create`, {
            recordId: randomUUID(),
            legalEntityId: company,
            relations: {},
            values: {
              [placesField('number')]: '5000',
              [placesField('stands_on')]: 'What goods cost',
            },
          });
        const glaze = await w.item('GLAZE');
        await w.lot(glaze, '3', '2');
        await w.lot(glaze, '2', '5');
        const apart = await followedApart(pool, at, [RENTAL]);
        await apart.follows(RENTAL, glaze, 'batch');

        const loans = await w.runtime.entry.run(w.manager, async (view) =>
          allOf(view as never, entity),
        );
        const parts = await lendingPart(pool, at, {
          acts: [CREATE, BACK, 'moveToCompany', 'takeMoveBack'],
          finishes: [BACK, 'takeMoveBack'],
          reads: [...loans.reads, TOGETHER_SOURCE],
          pages: loans.pages,
        });
        // Another customer: a company of the same ID that has the part.
        const [tenant, environment] = [randomUUID(), randomUUID()];
        await pool.query(
          "INSERT INTO platform.tenants(id,slug) VALUES($1,'other-kites')",
          [tenant],
        );
        await pool.query(
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'theirs')",
          [tenant, environment],
        );
        const theirs = (company: string, state: 'begun' | 'ending') =>
          pool.query(
            `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at)
             VALUES($1,$2,$3,$4,$5,current_date,'goLive',$6,clock_timestamp())`,
            [tenant, environment, company, LENDING, state, randomUUID()],
          );
        for (const company of [SHOP, RENTAL]) await theirs(company, 'begun');

        const app = await startComposedApplication({
          databaseUrl: w.databaseUrl,
          tenantSlug: 'part-together',
          port: 0,
          compiledApplication: application.compiled as never,
          seedProfile: 'blank',
        });
        const headers = { cookie: 'northstar-demo-actor=manager' };
        const http = engineHttp(app.baseUrl, headers);
        const pageOf = (type: string, record: string, company: string) =>
          `/?${new URLSearchParams({
            surface: `${N}surface.${type}_detail`,
            record,
            [`${N}parameter.${type}_get_legal_entity_scope`]: company,
          }).toString()}`;
        const get = async (path: string) => {
          const response = await fetch(new URL(path, app.baseUrl), { headers });
          return {
            status: response.status,
            text: plain(await response.text()),
          };
        };
        const listOf = (company: string) =>
          get(
            `/?${new URLSearchParams({
              surface: `${N}surface.${LOANS}_list`,
              [`${N}parameter.${LOANS}_list_legal_entity_scope`]: company,
            }).toString()}`,
          );
        const together = (company: string) => {
          const day = new Date().toISOString().slice(0, 10);
          return get(
            booksReportUrl(app.baseUrl, BOTH, company, {
              from: `${day.slice(0, 4)}-01-01`,
              through: day,
            }),
          );
        };
        const lend = (company: string, recordId: string = randomUUID()) =>
          said(
            w.world.invoke(`${LOANS}_create`, {
              recordId,
              legalEntityId: company,
              relations: {},
              values: { [`${N}field.${LOANS}_name`]: `Kite of ${company}` },
            }),
          );
        const back = (recordId: string) =>
          said(
            w.world.invoke(`${LOANS}_action_take_back`, {
              recordId,
              expectedRevision: 1,
            }),
          );
        const under = (company: string) => numbersIn(pool, company, glaze);
        /** 5 pieces and 16.00 in both together, and books and ledger agree. */
        const whole = async (when: string) => {
          const [a, b] = [
            await m.book(SHOP, glaze),
            await m.book(RENTAL, glaze),
          ];
          assert.deepEqual([a[0]! + b[0]!, a[1]! + b[1]!], [5, 1600], when);
          await m.agrees(SHOP, when);
          await m.agrees(RENTAL, when);
        };
        const typed = (quantity: string, arrives = '') => ({
          from: SHOP,
          fromPlace: w.location,
          to: RENTAL,
          toPlace: w.location,
          'goods.0.item': glaze,
          'goods.0.quantity': quantity,
          'goods.0.number': '',
          'goods.0.arrives': arrives,
        });
        const shopLoan = randomUUID();
        const rentalLoan = randomUUID();
        try {
          await t.test('nobody has it: no act, no page, no word', async () => {
            for (const company of [SHOP, RENTAL]) {
              assert.match(await lend(company), AWAY);
              const { status, text } = await listOf(company);
              assert.equal(status, 404);
              assert.doesNotMatch(text, /Kite loan|Lending/u);
            }
          });

          await t.test('the shop begins; the other has nothing', async () => {
            for (const company of [SHOP, HUT])
              await parts.row(company, 'begun');
            assert.equal(await lend(SHOP, shopLoan), 'saved');
            assert.match(await lend(RENTAL, rentalLoan), AWAY);
            assert.match((await listOf(SHOP)).text, /Kite of/u);
            assert.equal((await listOf(RENTAL)).status, 404);
            const report = await together(SHOP);
            assert.equal(report.status, 200, report.text.slice(0, 600));
            assert.match(report.text, /Rental does not have Lending\./u);
            assert.doesNotMatch((await together(RENTAL)).text, /Lending/u);
            // Goods go to a company that has not got it: both have to.
            const page = pageOf(LOANS, shopLoan, SHOP);
            const { html } = await http.review(page, send, typed('2', 'L-1'));
            const form = engineForm(html, 'review');
            const answer = form.stepKey
              ? plain((await http.post(page, form)).html)
              : plain(html);
            assert.match(answer, CHOSEN);
            await whole('nothing went');
            assert.deepEqual(await under(RENTAL), {});
          });

          let moved = '';
          await t.test('both have it, and goods go over', async () => {
            await parts.row(RENTAL, 'begun');
            assert.equal(await lend(RENTAL, rentalLoan), 'saved');
            assert.doesNotMatch((await together(SHOP)).text, /does not have/u);
            const page = pageOf(LOANS, shopLoan, SHOP);
            // Only the rental company follows it, so only there is a number owed.
            const none = await http.review(page, send, typed('3'));
            assert.match(
              plain(none.html),
              /RENTAL follows .*Enter the number it arrives under there/u,
            );
            const { html } = await http.review(page, send, typed('3', 'L-1'));
            const form = engineForm(html, 'review');
            const done = await http.post(page, form);
            assert.match(
              plain(done.html),
              /The goods left DEFAULT and came to RENTAL/u,
              plain(done.html).slice(0, 900),
            );
            assert.deepEqual(await under(SHOP), { '-': 2 });
            assert.deepEqual(await under(RENTAL), { 'L-1': 3 });
            await whole('after they went');
            moved = (
              await pool.query<{ id: string }>(
                'SELECT from_transaction_id AS id FROM platform.stock_company_moves',
              )
            ).rows[0]!.id;
          });

          await t.test('two people in the second of the ending', async () => {
            const page = pageOf(LOANS, shopLoan, SHOP);
            const { html } = await http.review(page, send, typed('1', 'L-2'));
            const form = engineForm(html, 'review');
            assert.ok(form.stepKey, plain(html).slice(0, 600));
            const late: Promise<string>[] = [];
            let answered = 0;
            await parts.alone(async (client) => {
              await parts.add(client, { company: RENTAL, becomes: 'ending' });
              late.push(
                lend(RENTAL),
                http.post(page, form).then((done) => plain(done.html)),
              );
              for (const one of late) void one.then(() => (answered += 1));
              await new Promise((resolve) => setTimeout(resolve, 700));
              assert.equal(answered, 0, 'one of them did not wait');
            });
            for (const one of await Promise.all(late))
              assert.match(one, ENDING);
            assert.deepEqual(await under(RENTAL), { 'L-1': 3 });
            await whole('nothing went after the ending');
          });

          await t.test('what is open is finished, nothing begins', async () => {
            assert.match(await lend(RENTAL), ENDING);
            assert.equal(await lend(SHOP), 'saved');
            // What ends stays to be seen.
            assert.equal((await listOf(RENTAL)).status, 200);
            assert.equal(await back(rentalLoan), 'saved');
            const half = pageOf('inventory_transaction', moved, SHOP);
            const seen = await http.open(half, home);
            const form = engineForm(seen.html, 'review');
            const done = await http.post(half, form);
            assert.match(
              plain(done.html),
              /The move was taken back/u,
              plain(seen.html).slice(0, 900),
            );
            assert.deepEqual(await under(SHOP), { '-': 5 });
            assert.deepEqual(await under(RENTAL), {});
            await whole('after it was taken back');
          });

          await t.test('another customer moves nothing here', async () => {
            for (const company of [SHOP, RENTAL])
              await theirs(company, 'ending');
            assert.equal(await lend(SHOP), 'saved');
            assert.match(await lend(RENTAL), ENDING);
          });

          await t.test('a company made now has none of it', async () => {
            await m.company(VAN, 'Van', false);
            assert.match(await lend(VAN), AWAY);
            assert.equal((await listOf(VAN)).status, 404);
          });

          await t.test('it begins again, goods and all', async () => {
            await parts.row(RENTAL, 'begun');
            assert.equal(await lend(RENTAL), 'saved');
            const page = pageOf(LOANS, shopLoan, SHOP);
            const { html } = await http.review(page, send, typed('5', 'L-3'));
            const done = await http.post(page, engineForm(html, 'review'));
            assert.match(plain(done.html), /came to RENTAL/u);
            assert.deepEqual(await under(RENTAL), { 'L-3': 5 });
            await whole('after it began again');
          });

          await t.test(
            'a return must still be allowed by the other company',
            async () => {
              // This version does not count a move back as finishing an open
              // loan. The earlier version above did, and the same act completed.
              const changed = await pool.query(
                `INSERT INTO platform.part_things(tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,release_id)
               SELECT tenant_id,environment_id,part,width,label,acts,array_remove(finishes,'takeMoveBack'),reads,pages,stops,boxes,release_id
                 FROM platform.part_things
                WHERE (tenant_id,environment_id,part)=($1,$2,$3)
                ORDER BY change_no DESC LIMIT 1`,
                [scope.t, scope.e, LENDING],
              );
              assert.equal(changed.rowCount, 1);
              const sent = await pool.query<{ id: string }>(
                `SELECT from_transaction_id AS id FROM platform.stock_company_moves
                WHERE (tenant_id,environment_id,from_company_id,to_company_id)=($1,$2,$3,$4)
                  AND from_transaction_id <> $5 AND undoes IS NULL`,
                [scope.t, scope.e, SHOP, RENTAL, moved],
              );
              assert.equal(sent.rowCount, 1);
              const half = pageOf(
                'inventory_transaction',
                sent.rows[0]!.id,
                SHOP,
              );
              const prior = engineForm(
                (await http.open(half, home)).html,
                'review',
              );
              assert.ok(prior.stepKey);
              await parts.row(RENTAL, 'ending');
              const denied =
                /Another company involved in this step .*Nothing was done/u;
              const seen = await http.open(half, home);
              assert.match(
                plain(seen.html),
                denied,
                'the return ignored the other company',
              );
              assert.ok(!engineForm(seen.html, 'review').stepKey);
              const late = await http.post(half, prior);
              assert.match(plain(late.html), denied);
              assert.deepEqual(await under(RENTAL), { 'L-3': 5 });
              await whole('after the return was refused');
            },
          );
        } finally {
          await app.close();
        }
      },
      application,
    );
  },
);
