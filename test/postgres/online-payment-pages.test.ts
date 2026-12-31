// postgres-suite: postgres-495 (estimate 61 s)
/**
 * PAY-ONLINE-1 on real pages, for an invoice type a company made: it adds the list and two
 * buttons in Customize, asks for a part of an invoice online, sees the link on the paper and
 * what came, and ends a link. Whoever has not the right, and a company that added nothing,
 * sees not a word of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  payCameFigure,
  payLinkFigure,
} from '../../packages/canonical-model/src/online-payment-source.js';
import {
  PAY,
  PAY_SOURCE,
  PAYOUT,
  PAYOUTS_SOURCE,
} from '../../packages/canonical-model/src/online-payment-types.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import {
  booksAuthored,
  type Json,
  NS,
} from '../helpers/monthly-books-world.js';
import {
  harbour,
  PAPER,
  withOnlinePayments,
} from '../helpers/online-payment-world.js';
import {
  NORTH_PAY,
  SOUTH_MONEY,
  StandInService,
} from '../helpers/payment-stand-ins.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import { MOORING } from '../helpers/write-off-designs.js';

const LIST = `${NS}:surface.custom_payments_online_list`;
const PAYOUTS = `${NS}:surface.custom_payouts_list`;
const press = (
  design: readonly Json[],
  surface: string,
  kind: string,
  label: string,
) => {
  const option = allPopupOptions(booksAuthored(design) as never).find(
    (one) => one.surface === surface && one.engine?.kind === kind,
  );
  assert.ok(option, `${kind} is not offered on ${surface}`);
  return popupCommand([option], {
    option: popupOptionId(option),
    inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
    label,
    yes: 'Yes, ask for it',
  });
};

test('nothing of it is there for a design no paper of which can be paid so', () => {
  const found = engineCatalogue(booksAuthored([]));
  assert.deepEqual(found.problems, []);
  assert.equal(found.sources.has(PAY_SOURCE), false);
  assert.equal(found.sources.has(PAYOUTS_SOURCE), false);
  const own = engineCatalogue(booksAuthored(harbour()));
  assert.deepEqual(own.problems, []);
  assert.equal(own.sources.has(PAY_SOURCE), true);
  assert.deepEqual(
    own.figuresOf
      .get(PAPER)!
      .map(({ figureId }) => figureId)
      .filter((id) => id.startsWith('northstar.payonline')),
    [payCameFigure(PAPER), payLinkFigure(PAPER)].sort(),
  );
});

test(
  'a company asks for payments online by its own buttons',
  { timeout: 500_000 },
  async (t) => {
    const lists: Json[] = [];
    for (const source of [PAY_SOURCE, PAYOUTS_SOURCE])
      lists.push(
        readyList(source)(
          booksAuthored([...harbour(), ...lists]) as never,
        ) as Json,
      );
    /** The two figures as columns of the list of its own invoices. */
    const view = {
      kind: 'saveListView',
      surface: `${NS}:surface.${MOORING}_list`,
      label: 'Paid online',
      columns: [
        `${NS}:list_column.${MOORING}_list_name`,
        payLinkFigure(PAPER),
        payCameFigure(PAPER),
      ],
      sort: [],
      filters: [],
    };
    const placed = [...harbour(), ...lists] as Json[];
    const ask = press(
      placed,
      `${NS}:surface.${MOORING}_detail`,
      'payOnline',
      'Pay online',
    );
    const end = press(placed, LIST, 'endPayLink', 'End the link');
    await withOnlinePayments(
      'online-payment-pages',
      async (w) => {
        const customer = await w.supplier('Ada Moss');
        const cookie = { cookie: 'northstar-demo-actor=manager' };
        const http = engineHttp(w.app.baseUrl, cookie);
        const pathOf = (record: string) =>
          w.recordUrl(MOORING, record).slice(w.app.baseUrl.length);
        const listPath = async () => {
          const scope = await w.app.runtime.entry.run(
            { headers: cookie },
            (view) =>
              Promise.resolve(
                readCompiledSurfaceDataBinding(
                  view as never,
                  readCompiledSurfaceManifest(view as never).surfaces.find(
                    ({ surfaceId }) => surfaceId === LIST,
                  )!,
                ).query.legalEntityScope!.operand.parameterId,
              ),
          );
          return `/?${new URLSearchParams({ surface: LIST, [scope]: COMPANY }).toString()}`;
        };
        const rows = (list = LIST) =>
          w.app.runtime.entry.run({ headers: cookie }, (view) =>
            readSourceView(
              w.app.runtime.queryGateway,
              view as never,
              list,
              'All',
              COMPANY,
            ),
          );
        const text = (html: string) =>
          html.replaceAll(/<[^>]+>/gu, ' ').replaceAll(/\s+/gu, ' ');

        const paper = await w.invoice(customer, '500');
        await t.test(
          'without the right there is no button, no form and no list',
          async () => {
            const page = await w.visit(w.recordUrl(MOORING, paper));
            assert.equal(page.status, 200);
            assert.doesNotMatch(page.text, /Pay online/u);
            const form = await http.open(pathOf(paper), ask.actionId);
            assert.doesNotMatch(form.html, /name="ask:amount"/u);
            await assert.rejects(rows());
          },
        );

        await w.mayConnect();
        await w.mayAsk();
        await w.named('manager', 'Robin Hale');
        await t.test('no service takes the money yet: it says so', async () => {
          const form = await http.open(pathOf(paper), ask.actionId);
          assert.match(
            text(form.html),
            /No connection of this company takes payments in CAD/u,
          );
        });
        const at = await w.connect(new StandInService(NORTH_PAY));

        await t.test(
          'a part is asked for, and the yes says all of it',
          async () => {
            const form = await http.open(pathOf(paper), ask.actionId);
            assert.match(form.html, /value="500\.00"/u);
            const wrong = await http.review(pathOf(paper), ask.actionId, {
              amount: '500.01',
              until: new Date(Date.now() + 5 * 86_400_000)
                .toISOString()
                .slice(0, 10),
            });
            assert.match(
              text(wrong.html),
              /At most 500\.00 CAD can be asked for now/u,
            );
            const until = new Date(Date.now() + 5 * 86_400_000)
              .toISOString()
              .slice(0, 10);
            const review = await http.review(pathOf(paper), ask.actionId, {
              amount: '200',
              until,
            });
            assert.match(
              text(review.html),
              new RegExp(
                `200\\.00 CAD of MI-\\d+ can be paid online until ${until}.*500\\.00 CAD is open\\. Whoever has the link can pay it`,
                'u',
              ),
            );
            const yes = engineForm(review.html, 'review');
            const [first, second] = await Promise.all([
              http.post(pathOf(paper), yes),
              http.post(pathOf(paper), yes),
            ]);
            for (const one of [first, second])
              assert.ok(
                [200, 303, 409].includes(one.status),
                String(one.status),
              );
            // The same yes twice, at once and later, asks once.
            await http.post(pathOf(paper), yes);
            assert.deepEqual(
              await w.asOwner(
                'SELECT amount::text, state, open_until::date::text AS day FROM platform.pay_links',
              ),
              [
                {
                  amount: '20000',
                  state: 'waiting',
                  day: new Date(Date.parse(until) + 86_400_000)
                    .toISOString()
                    .slice(0, 10),
                },
              ],
            );
          },
        );

        await t.test(
          'the list shows the link, then what came on it',
          async () => {
            await w.work(at.there);
            const [open] = (await rows()).rows;
            assert.equal(open!.text[PAY.stands], 'Can be paid');
            assert.equal(open!.recordId, paper);
            assert.match(
              String(open!.values[PAY.page]),
              /^https:\/\/pay\.north-pay\.test\//u,
            );
            const page = [...at.there.pages.values()][0]!;
            at.there.pay(page, { fee: 610n });
            await w.tell(
              at,
              at.there.tell({
                id: 'x',
                page: page.id,
                amount: page.amount,
                currency: 'CAD',
              }),
            );
            await w.work(at.there);
            const [came, ...others] = (await rows()).rows;
            assert.deepEqual(others, []);
            assert.deepEqual(
              [PAY.stands, PAY.why, PAY.amount, PAY.fee, PAY.page].map(
                (one) => came!.text[one] ?? null,
              ),
              [
                'Paid, waits to be booked',
                null,
                '200.00 CAD',
                '6.10 CAD',
                null,
              ],
            );
            assert.equal(
              String(came!.values[PAY.paid]).slice(0, 10),
              new Date().toISOString().slice(0, 10),
            );
            assert.equal(came!.values[PAY.waitsFor], 'Robin Hale');
          },
        );

        await t.test(
          'what only a message says is not said to be there',
          async () => {
            const south = await w.connect(new StandInService(SOUTH_MONEY));
            const loose = south.there.payWithoutPage(4500n, 'CAD');
            const seen = async () =>
              (await rows()).rows
                .filter(({ text: said }) => said[PAY.amount] === '45.00 CAD')
                .map(({ text: said, recordId }) => [
                  said[PAY.stands],
                  said[PAY.why] ?? null,
                  recordId ?? null,
                ]);
            await w.tell(south, south.there.tell(loose));
            const heard = [
              'The service has not confirmed this yet',
              null,
              null,
            ];
            assert.deepEqual(await seen(), [heard]);
            // The service knows nothing of it: it stays unconfirmed.
            south.there.payments.clear();
            await w.work(south.there);
            assert.deepEqual(await seen(), [heard]);
            south.there.payments.set(loose.id, loose);
            await w.wait(1);
            await w.work(south.there);
            assert.deepEqual(await seen(), [
              [
                'Paid, waits to be booked',
                'Nobody here asked for it: say whose it is',
                null,
              ],
            ]);
          },
        );

        await t.test(
          'beside the paper stands what came, for whoever reads it',
          async () => {
            const page = await w.visit(
              w.listUrl(MOORING, {
                view: `${NS}:list_view.custom_${MOORING}_list_paid_online`,
              }),
            );
            assert.match(
              page.text,
              /200\.00 CAD came online on \d{4}-\d{2}-\d{2} and waits to be booked/u,
            );
            const again = await http.open(pathOf(paper), ask.actionId);
            assert.match(
              text(again.html),
              /Came online, not booked yet 200\.00 CAD/u,
            );
            assert.match(again.html, /value="300\.00"/u);
          },
        );

        await t.test('a link is ended on its row, once', async () => {
          const other = await w.invoice(customer, '80');
          const id = await w.open(at, other, 8000);
          await w.work(at.there);
          const path = await listPath();
          const review = await http.open(path, end.actionId, id);
          assert.match(text(review.html), /80\.00 CAD/u);
          await http.post(path, engineForm(review.html, 'review'));
          assert.equal((await w.link(id)).end_why, 'person');
          const twice = await http.open(path, end.actionId, id);
          assert.match(text(twice.html), /ended already/u);
          await w.work(at.there);
          assert.equal((await w.link(id)).state, 'closed');
          const row = (await rows()).rows.find(({ rowId }) => rowId === id)!;
          assert.deepEqual(
            [row.text[PAY.stands], row.text[PAY.why]],
            ['Closed, not paid', 'A person ended it'],
          );
          // A payment is no link.
          const paid = (await rows()).rows.find(
            ({ recordId }) => recordId === paper,
          )!;
          const none = await http.open(path, end.actionId, paid.rowId);
          assert.doesNotMatch(none.html, /data-step-review/u);
        });

        await t.test(
          'the list of payouts says what arrives, what it is made of and what is in the way',
          async () => {
            const page = [...at.there.pages.values()][0]!;
            const paid = [...at.there.payments.values()].find(
              (one) => one.page === page.id,
            )!;
            const loose = Object.assign(
              at.there.payWithoutPage(80000n, 'CAD'),
              {
                fee: 2320n,
              },
            );
            at.there.payOut([paid, loose], [{ kind: 'charge', gross: -500n }]);
            at.there.payOut([at.there.payWithoutPage(10000n, 'CAD')], [], {
              net: 9000n,
            });
            // One the service pays out, and does not know when it is asked for it.
            const lost = at.there.payWithoutPage(700n, 'CAD');
            at.there.payOut([lost]);
            at.there.payments.delete(lost.id);
            await w.wait(1);
            await w.work(at.there);
            const shown = [
              PAYOUT.net,
              PAYOUT.payments,
              PAYOUT.fees,
              PAYOUT.charges,
              PAYOUT.many,
              PAYOUT.stands,
              PAYOUT.why,
            ];
            const waits = 'Paid out, waits to be brought to the bank';
            assert.deepEqual(
              (await rows(PAYOUTS)).rows
                .map(({ text: said }) => shown.map((one) => said[one] ?? null))
                .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
              [
                [
                  '7.00 CAD',
                  '7.00 CAD',
                  '0.00 CAD',
                  '0.00 CAD',
                  '1',
                  waits,
                  'The service has not confirmed a payment in it yet',
                ],
                [
                  '90.00 CAD',
                  '100.00 CAD',
                  '0.00 CAD',
                  '0.00 CAD',
                  '1',
                  waits,
                  'What the service says arrives is not what its parts come to',
                ],
                [
                  '965.70 CAD',
                  '1,000.00 CAD',
                  '29.30 CAD',
                  '-5.00 CAD',
                  '2',
                  waits,
                  'A payment in it is not booked yet',
                ],
              ].sort((a, b) => a[0]!.localeCompare(b[0]!)),
            );
            const [mine] = (await rows()).rows.filter(
              ({ recordId, text: said }) =>
                recordId === paper && said[PAY.amount] === '200.00 CAD',
            );
            assert.equal(
              String(mine!.values[PAY.paidOut]).slice(0, 10),
              new Date().toISOString().slice(0, 10),
            );
          },
        );

        await t.test(
          'read without one list, each in turn, nothing is told that is not so',
          async () => {
            const { asked } = await oneListAway({
              admin: w.pool,
              gateway: w.app.runtime.queryGateway,
              run: (work) =>
                w.app.runtime.entry.run({ headers: cookie }, (view) =>
                  work(view as never),
                ),
              company: COMPANY,
            });
            assert.deepEqual(
              asked
                .filter((one) => one.startsWith('northstar.payonline'))
                .sort(),
              [
                payCameFigure(PAPER),
                payLinkFigure(PAPER),
                'northstar.payonline:source.payments',
                'northstar.payonline:source.payouts',
              ],
            );
          },
        );

        await t.test(
          'somebody kept from the paper is told of the money alone, or of nothing',
          async () => {
            const buyer = { cookie: 'northstar-demo-actor=buyer' };
            const page = await fetch(w.recordUrl(MOORING, paper), {
              headers: buyer,
            });
            assert.doesNotMatch(await page.text(), /Pay online/u);
            const listed = () =>
              w.app.runtime.entry.run({ headers: buyer }, (view) =>
                readSourceView(
                  w.app.runtime.queryGateway,
                  view as never,
                  LIST,
                  'All',
                  COMPANY,
                ),
              );
            await assert.rejects(listed());
          },
        );

        await t.test(
          'who may ask for payments and does not read such papers: no row, no number, no figure, no button',
          async () => {
            const { rows: reads } = await w.pool.query<{ p: string }>(
              'SELECT DISTINCT permission_id AS p FROM platform.current_policy_permission_grants WHERE permission_id LIKE $1',
              [`%.custom_${MOORING.replace('custom_', '')}%read%`],
            );
            assert.ok(reads.length > 0);
            await w.g.holds(
              'buyer',
              null,
              reads.map(({ p }) => p),
            );
            const buyer = { cookie: 'northstar-demo-actor=buyer' };
            // The right itself is there.
            const [may] = await w.asPerson<{ yes: boolean }>(
              'SELECT EXISTS (SELECT FROM platform.pay_payout_review($1,$2,gen_random_uuid())) AS yes',
              [COMPANY, w.releaseId],
              'buyer',
            );
            assert.equal(may!.yes, true);
            assert.equal(await w.review(paper, { actor: 'buyer' }), null);
            const [number] = await w.asOwner<{ paper: string }>(
              'SELECT paper FROM platform.pay_links WHERE record_id=$1 LIMIT 1',
              [paper],
            );
            const seen: string[] = [];
            for (const url of [
              w.recordUrl(MOORING, paper),
              w.listUrl(MOORING, {
                view: `${NS}:list_view.custom_${MOORING}_list_paid_online`,
              }),
              `${w.app.baseUrl}${await listPath()}`,
            ])
              seen.push(await (await fetch(url, { headers: buyer })).text());
            for (const html of seen) {
              assert.ok(!html.includes(number!.paper), number!.paper);
              assert.doesNotMatch(html, /came online on|data-button="Pay/u);
              assert.doesNotMatch(html, new RegExp(ask.actionId, 'u'));
            }
            const told = await w.app.runtime.entry
              .run({ headers: buyer }, (view) =>
                readSourceView(
                  w.app.runtime.queryGateway,
                  view as never,
                  LIST,
                  'All',
                  COMPANY,
                ),
              )
              .then(
                ({ rows: found }) => found.filter((one) => one.recordId),
                () => [],
              );
            assert.deepEqual(told, []);
            const fitting = await w.asPerson(
              'SELECT * FROM platform.pay_book_fitting($1)',
              [COMPANY],
              'buyer',
            );
            assert.deepEqual(fitting, []);
          },
        );

        await t.test(
          'ten thousand payments are listed in a few seconds',
          async () => {
            const client = await w.pool.connect();
            try {
              await client.query("SET session_replication_role = 'replica'");
              await client.query(
                `WITH l AS (INSERT INTO platform.pay_links (tenant_id,environment_id,company_id,connection_id,at_service,entity_id,record_id,party_id,paper,currency,amount,
                   open_until,client_key,asked_by,state,settled_at,next_at)
                 SELECT k.tenant_id,k.environment_id,k.company_id,k.connection_id,k.at_service,k.entity_id,k.record_id,k.party_id,k.paper,k.currency,100+n,
                   k.open_until,gen_random_uuid(),k.asked_by,'paid',now(),NULL
                   FROM (SELECT * FROM platform.pay_links WHERE record_id=$1 LIMIT 1) k, generate_series(1,10000) n RETURNING *)
               INSERT INTO platform.pay_payments (tenant_id,environment_id,company_id,connection_id,at_service,link_id,about,reference,state,confirmed_at,amount,currency,paid_at,trial,next_at)
                 SELECT l.tenant_id,l.environment_id,l.company_id,l.connection_id,l.at_service,l.link_id,'payment',l.link_id::text,'confirmed',now(),l.amount,l.currency,now(),false,NULL FROM l`,
                [paper],
              );
              // All of them paid out, a hundred at a time.
              await client.query(
                `WITH y AS (SELECT p.*, 1 + (row_number() OVER (ORDER BY p.payment_id) - 1) / 100 AS g FROM platform.pay_payments p WHERE p.reference = p.link_id::text),
                 o AS (INSERT INTO platform.pay_payouts (tenant_id,environment_id,company_id,connection_id,at_service,reference,state,net,currency,sent_at,trial,digest,next_at)
                   SELECT y.tenant_id,y.environment_id,y.company_id,y.connection_id,y.at_service,'many-'||y.g,'sent',sum(y.amount),'CAD',now(),false,'x',NULL FROM y GROUP BY 1,2,3,4,5,y.g RETURNING *)
                 INSERT INTO platform.pay_payout_parts (tenant_id,environment_id,company_id,payout_id,part,connection_id,at_service,kind,reference,gross,fee)
                   SELECT o.tenant_id,o.environment_id,o.company_id,o.payout_id,row_number() OVER (PARTITION BY y.g),o.connection_id,o.at_service,'payment',y.reference,y.amount,0
                     FROM y JOIN o ON o.reference = 'many-'||y.g`,
              );
            } finally {
              await client.query("SET session_replication_role = 'origin'");
              client.release();
            }
            await w.pool.query(
              'ANALYZE platform.pay_links, platform.pay_payments, platform.pay_payouts, platform.pay_payout_parts',
            );
            const began = performance.now();
            const { total } = await rows();
            const took = performance.now() - began;
            assert.ok(total >= 10_000, String(total));
            t.diagnostic(`10,000 payments listed in ${took.toFixed(0)} ms`);
            assert.ok(took < 8_000, `it took ${took.toFixed(0)} ms`);
            const again = performance.now();
            assert.equal((await rows(PAYOUTS)).total, 103);
            const payouts = performance.now() - again;
            t.diagnostic(`their payouts listed in ${payouts.toFixed(0)} ms`);
            assert.ok(payouts < 8_000, `it took ${payouts.toFixed(0)} ms`);
          },
        );
      },
      () => [...lists, ask, end, view] as unknown as Json[],
    );
  },
);
