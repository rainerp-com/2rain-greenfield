// postgres-suite: postgres-867 (estimate 110 s)
/**
 * BANK-MATCH-1, slice 2, on real pages: a line of a statement finds what it stands for among
 * invoices and bills nobody booked a payment for. One press makes the payment, uses it, books
 * the difference and matches all of it; undoing takes all of it back. A harbour's own invoices
 * and an office's own bills: no line of the program knows these types. Invented figures.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  BANK_LINES_SOURCE,
  BANK_MATCHES,
  BANK_MATCHES_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  BILL_TYPE,
  booksAuthored,
  NS,
  supplierTypes,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import {
  MOORING,
  mooringInvoice,
  mooringPayment,
  neverPaid,
  PAID,
} from '../helpers/write-off-designs.js';

const LINES = `${NS}:surface.custom_bank_lines_list`;
const MATCHES = `${NS}:surface.custom_matches_with_the_bank_list`;
const before = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const DAY = before(20);
const said = {
  kind: 'declareMatching',
  days: '5',
  most: '2.50',
  differenceAccount: '6000',
  byItself: 'exact',
  upTo: '5000',
};

test(
  'a line finds the papers it pays, and one press books it all',
  { timeout: 700_000 },
  async (t) => {
    const chain: Json[] = [mooringInvoice()];
    chain.push(mooringPayment(chain));
    // A credit that writes off is used on invoices too, and is no payment.
    chain.push(neverPaid(chain), supplierTypes());
    const lists = [BANK_LINES_SOURCE, BANK_MATCHES_SOURCE].map((source) =>
      readyList(source)(booksAuthored([]) as never),
    );
    const button = (surface: string, kind: string) => {
      const option = allPopupOptions(
        booksAuthored([...chain, ...lists]) as never,
      ).find((one) => one.surface === surface && one.engine?.kind === kind);
      assert.ok(option, `${kind} is not offered on ${surface}`);
      return popupCommand([option], {
        option: popupOptionId(option),
        inputs: option.fields.map(({ id }) => ({
          binding: id,
          source: 'entry',
        })),
        label: 'Press',
        yes: 'Yes',
      });
    };
    const tie = button(LINES, 'matchLine');
    const undo = button(MATCHES, 'undoMatch');
    await withMonthlyBooks(
      'bank-match-papers',
      [
        ...chain,
        ...lists,
        tie as unknown as Json,
        undo as unknown as Json,
        said,
      ],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const bank = w.accounts.get(`${COMPANY} 1010`)!;
        const line = async (amount: number, words: string, day = DAY) => {
          const [made] = await w.asOwner<{ id: string }>(
            `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
                 first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
               SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'CAD','file','bank.csv',repeat(replace(gen_random_uuid()::text,'-',''),2),$3,$3,false,
                 1,0,gen_random_uuid(),gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$4 RETURNING *)
             INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
               SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'CAD',i.import_id,1,$3,$5,$6 FROM i RETURNING line_id AS id`,
            [COMPANY, bank, DAY, w.releaseId, amount, words],
          );
          if (day !== DAY) assert.fail('one day in this test');
          return made!.id;
        };
        const party = async (name: string) => w.supplier(name);
        /** An issued invoice of the harbour. */
        const invoice = async (
          customer: string,
          amount: string,
          day = before(50),
        ) => {
          const recordId = randomUUID();
          const own = (local: string) => `${NS}:field.${MOORING}_${local}`;
          await g.done(`${MOORING}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'Berth',
              [own('currency')]: 'CAD',
              [own('document_date')]: day,
            },
            relations: { [`${NS}:relation.${MOORING}_customer`]: customer },
          });
          await g.done(`${MOORING}_lines_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [own('lines_line_number')]: '1',
              [own('lines_item')]: 'Berth',
              [own('lines_amount')]: amount,
            },
            relations: { [`${NS}:relation.${MOORING}_lines_parent`]: recordId },
          });
          await w.issue(MOORING, recordId);
          return recordId;
        };
        const standing = async (type: string, id: string) => {
          const one = (await w.documents(type)).find((row) => row.id === id)!;
          return `${one.state} ${one.balance ?? ''}`;
        };
        const mooring = (id: string) => standing(`${NS}:entity.${MOORING}`, id);
        const payments = async () =>
          (await w.documents(`${NS}:entity.${PAID}`)).map(
            ({ state, total }) => `${state} ${total ?? ''}`,
          );
        const pathOf = async (surface: string) => {
          const scope = await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              Promise.resolve(
                readCompiledSurfaceDataBinding(
                  view as never,
                  readCompiledSurfaceManifest(view as never).surfaces.find(
                    ({ surfaceId }) => surfaceId === surface,
                  )!,
                ).query.legalEntityScope!.operand.parameterId,
              ),
          );
          return `/?${new URLSearchParams({ surface, [scope]: COMPANY }).toString()}`;
        };
        const [linesAt, matchesAt] = [
          await pathOf(LINES),
          await pathOf(MATCHES),
        ];
        const http = (actor = 'manager') =>
          engineHttp(w.app.baseUrl, {
            cookie: `northstar-demo-actor=${actor}`,
          });
        const text = (html: string) =>
          (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
            .replaceAll(/<[^>]*>/gu, ' ')
            .replaceAll(/\s+/gu, ' ');
        /** The form of a line: its boxes, which are ticked, and its hints. */
        const open = async (id: string, actor?: string) => {
          const { html } = await http(actor).open(linesAt, tie.actionId, id);
          const boxes = [
            ...html.matchAll(
              /<label><input type="checkbox" name="(tick:entries:[^"]+)"([^>]*)>([^<]*)<\/label>/gu,
            ),
          ].map(([label, name, more]) => ({
            name: name!,
            ticked: / checked/u.test(more!),
            says: text(label).trim(),
          }));
          return { text: text(html), boxes };
        };
        const review = async (
          id: string,
          names: readonly string[],
          more: Readonly<Record<string, string>> = {},
        ) => {
          const answer = await http().post(linesAt, {
            stepButton: tie.actionId,
            stepRow: id,
            stepStage: 'review',
            stepSeveral: 'entries',
            ...Object.fromEntries(names.map((name) => [name, '1'])),
            ...more,
          });
          return { ...answer, text: text(answer.html) };
        };
        const yes = async (at: string, html: string, stepKey?: string) =>
          text(
            (
              await http().post(at, {
                ...engineForm(html, 'review'),
                ...(stepKey && { stepKey }),
              })
            ).html,
          );
        /** What the finder ticked, read and given its yes. */
        const press = async (id: string) => {
          const { boxes } = await open(id);
          const right = await review(
            id,
            boxes.filter(({ ticked }) => ticked).map(({ name }) => name),
          );
          return { review: right, done: await yes(linesAt, right.html) };
        };
        const undoOf = async (words: string) => {
          const { rows } = await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              readSourceView(
                w.app.runtime.queryGateway,
                view as never,
                MATCHES,
                'All',
                COMPANY,
              ),
          );
          const row = rows.find(
            ({ text: one }) => one[BANK_MATCHES.words] === words,
          )!;
          const asked = await http().review(
            matchesAt,
            undo.actionId,
            {},
            row.rowId,
          );
          return { asked: text(asked.html), html: asked.html };
        };

        const miller = await party('Miller Boats');

        await t.test(
          '1,043.00 finds three invoices of one customer among others; two yeses are one payment',
          async () => {
            const other = await party('Another One');
            await invoice(other, '1000');
            await invoice(other, '43');
            const three = [
              await invoice(miller, '500'),
              await invoice(miller, '300'),
              await invoice(miller, '243'),
            ];
            const id = await line(104300, 'E-TRANSFER MILLER BOATS');
            const { boxes, text: form } = await open(id);
            assert.equal(boxes.length, 5, form.slice(-2000));
            assert.deepEqual(
              boxes
                .filter(({ ticked }) => ticked)
                .map(({ says }) => /Miller Boats.* ([\d.]+)$/u.exec(says)?.[1])
                .sort(),
              ['243.00', '300.00', '500.00'],
              form.slice(-2000),
            );
            const right = await review(
              id,
              boxes.filter(({ ticked }) => ticked).map(({ name }) => name),
            );
            assert.match(
              right.text,
              /A payment of 1,043\.00 from Miller Boats is booked on 1010 Bank/u,
              right.text.slice(-1500),
            );
            const at = await w.entries();
            const key = randomUUID();
            const both = await Promise.all([
              yes(linesAt, right.html, key),
              yes(linesAt, right.html, key),
            ]);
            assert.ok(
              both.some((one) => /The line is matched/u.test(one)),
              both.join('\n').slice(-2500),
            );
            assert.match(
              await yes(linesAt, right.html, key),
              /The line is matched|did it before/u,
            );
            assert.equal(await w.entries(), at + 1);
            for (const one of three)
              assert.equal(await mooring(one), 'settled 0');
            assert.deepEqual(await payments(), ['settled 1043']);
          },
        );

        await t.test(
          '497.50 pays an invoice of 500.00 and books 2.50; undone, the invoice is open and the payment void',
          async () => {
            const own = await party('Kessler Rowing');
            const paper = await invoice(own, '500');
            const id = await line(49750, 'KESSLER ROWING LESS FEE');
            const [at, books] = [await w.entries(), await w.books()];
            const { review: right, done } = await press(id);
            assert.match(
              right.text,
              /The difference of 2\.50 is booked on 6000/u,
              right.text.slice(-1500),
            );
            assert.match(done, /The line is matched/u, done.slice(-1500));
            assert.equal(await w.entries(), at + 2);
            assert.equal(await mooring(paper), 'settled 0');
            const now = await w.books();
            assert.equal(
              Number(now['1010']) - Number(books['1010'] ?? 0),
              49750,
            );
            assert.equal(
              Number(now['6000'] ?? 0) - Number(books['6000'] ?? 0),
              250,
            );
            const back = await undoOf('KESSLER ROWING LESS FEE');
            assert.match(
              back.asked,
              /was made with it\. It is taken off MI-\d+, open again after that, and is made void today/u,
              back.asked.slice(-1500),
            );
            const undone = await yes(matchesAt, back.html);
            assert.match(undone, /The match is undone/u, undone.slice(-1500));
            assert.equal(await w.entries(), at + 4);
            assert.equal(await mooring(paper), 'open 500');
            assert.deepEqual(
              Object.entries(await w.books()).filter(
                ([code, net]) => net !== '0' && net !== books[code],
              ),
              [],
              'something of it stands in the books',
            );
            assert.ok((await payments()).includes('void 500'));
            // The line finds the invoice again.
            assert.match((await press(id)).done, /The line is matched/u);
          },
        );

        await t.test('two equal invoices: it asks', async () => {
          const own = await party('Twin Hulls');
          await invoice(own, '850');
          await invoice(own, '850');
          const id = await line(85000, 'TWIN HULLS');
          const { boxes, text: form } = await open(id);
          assert.match(form, /2 answers fit this amount/u, form.slice(-1500));
          assert.equal(boxes.filter(({ ticked }) => ticked).length, 0);
        });

        await t.test(
          'money out pays a bill, and one line pays two customers with a difference: three entries in one press',
          async () => {
            const supplier = await party('Rope Works');
            const bill = await w.bill(supplier, 'Rope', '120', before(40));
            const out = await press(await line(-12000, 'ROPE WORKS'));
            assert.match(
              out.done,
              /The line is matched/u,
              out.done.slice(-1500),
            );
            assert.equal(await standing(BILL_TYPE, bill), 'settled 0');
            const [one, two] = [
              await party('North Pier'),
              await party('South Pier'),
            ];
            const papers = [
              await invoice(one, '350'),
              await invoice(two, '251'),
            ];
            const id = await line(60000, 'NORTH PIER AND SOUTH PIER');
            const { boxes } = await open(id);
            const right = await review(
              id,
              boxes
                .filter(({ says }) => /(?:North|South) Pier/u.test(says))
                .map(({ name }) => name),
            );
            assert.match(right.text, /350\.00 from North Pier/u);
            assert.match(right.text, /251\.00 from South Pier/u);
            const at = await w.entries();
            const done = await yes(linesAt, right.html);
            assert.match(done, /The line is matched/u, done.slice(-1500));
            assert.equal(await w.entries(), at + 3);
            for (const paper of papers)
              assert.equal(await mooring(paper), 'settled 0');
            const back = await undoOf('NORTH PIER AND SOUTH PIER');
            const undone = await yes(matchesAt, back.html);
            assert.match(undone, /The match is undone/u, undone.slice(-1500));
            assert.equal(await w.entries(), at + 6);
            assert.deepEqual(await Promise.all(papers.map(mooring)), [
              'open 350',
              'open 251',
            ]);
          },
        );

        await t.test(
          'a part of an invoice; and two people at one invoice: the second is told, and nothing of theirs is written',
          async () => {
            const own = await party('Delta Sail');
            const paper = await invoice(own, '900');
            const id = await line(20000, 'DELTA SAIL');
            const { boxes } = await open(id);
            const box = boxes.find(({ says }) => /Delta Sail/u.test(says))!;
            const part = await review(id, [box.name]);
            assert.match(part.text, /200\.00 700\.00/u, part.text.slice(-1200));
            assert.match(await yes(linesAt, part.html), /The line is matched/u);
            assert.equal(await mooring(paper), 'partially_settled 700');
            const [mine, theirs] = [
              await line(70000, 'DELTA SAIL REST'),
              await line(70000, 'DELTA SAIL REST'),
            ];
            const reads = [];
            for (const one of [mine, theirs]) {
              const form = await open(one);
              reads.push(
                await review(one, [
                  form.boxes.find(({ says }) => /Delta Sail/u.test(says))!.name,
                ]),
              );
            }
            const at = await w.entries();
            const answers = await Promise.all(
              reads.map(({ html }) => yes(linesAt, html)),
            );
            assert.equal(
              answers.filter((one) => /The line is matched/u.test(one)).length,
              1,
              answers.join('\n').slice(-2500),
            );
            assert.equal(await w.entries(), at + 1);
            assert.equal(await mooring(paper), 'settled 0');
          },
        );

        await t.test(
          'somebody issues for a customer while a payment of theirs is matched: both are done, round after round',
          async () => {
            const own = await party('Busy Dock');
            for (let round = 0; round < 6; round += 1) {
              const paper = await invoice(own, String(410 + round));
              const id = await line(41000 + round * 100, 'BUSY DOCK');
              const { boxes } = await open(id);
              const right = await review(
                id,
                boxes.filter(({ ticked }) => ticked).map(({ name }) => name),
              );
              const [done] = await Promise.all([
                yes(linesAt, right.html),
                invoice(own, String(9000 + round)),
              ]);
              assert.match(done, /The line is matched/u, done.slice(-1500));
              assert.equal(await mooring(paper), 'settled 0');
            }
          },
        );

        await t.test(
          'by itself only what fits exactly; anything else waits with its reason',
          async () => {
            const deeds: unknown[] = [];
            const alone = (id: string, no: string | null = null) =>
              w.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                async (view) => {
                  const [run] = await w.asOwner<{ id: string }>(
                    `INSERT INTO platform.agent_runs(tenant_id,environment_id,run_id,company_id,owner_principal_id,seq,last_at,status,standing)
                       VALUES ($1,$2,gen_random_uuid(),$3,$4,0,0,'open','{}') RETURNING run_id AS id`,
                    [
                      view.tenantId,
                      view.environmentId,
                      COMPANY,
                      view.principalId,
                    ],
                  );
                  return w.app.runtime.matchItself(
                    view as never,
                    COMPANY,
                    id,
                    randomUUID(),
                    {
                      runId: run!.id,
                      may: (deed) => {
                        deeds.push(deed);
                        return Promise.resolve(no);
                      },
                    },
                  );
                },
              );
            const own = await party('Harbour Cafe');
            const paper = await invoice(own, '77.7');
            assert.match(
              (await alone(await line(7770, 'SOMEBODY')))!,
              /Another open line|no name or number/u,
            );
            const named = await line(7770, 'HARBOUR CAFE');
            // The nameless line could be the same money.
            assert.match((await alone(named))!, /Another open line/u);
            await w.asOwner(
              `UPDATE platform.bank_lines SET live=false, gone_reason='takenBack', gone_principal_id=gen_random_uuid(),
                   gone_invocation_id=gen_random_uuid(), gone_at=now() WHERE words='SOMEBODY'`,
            );
            const at = await w.entries();
            // The company's limits on its AI hold for it, as for whatever else a run does.
            assert.deepEqual(deeds, []);
            assert.equal(
              await alone(named, 'Your company said no.'),
              'Your company said no.',
            );
            assert.deepEqual(deeds, [
              {
                kind: 'moneyMoving',
                recordTypeIds: [`${NS}:entity.${PAID}`],
                amount: { currency: 'CAD', amount: 7770n },
              },
            ]);
            assert.equal(await w.entries(), at);
            assert.equal(await alone(named), null);
            assert.equal(await w.entries(), at + 1);
            // Its payment and its match are the AI's in the books, not a press.
            assert.deepEqual(
              await w.asOwner(
                `SELECT DISTINCT i.channel FROM platform.bank_match_proofs f JOIN platform.bank_match_sets q USING (tenant_id, environment_id, match_set)
                   JOIN platform.trust_action_invocations i ON i.invocation_id = q.invocation_id
                     OR i.invocation_id IN (SELECT x.operation_receipt_id FROM platform.ledger_entries x WHERE x.entry_id = ANY (f.payments)) WHERE f.by_itself`,
              ),
              [{ channel: 'AGENT' }],
            );
            assert.equal(await mooring(paper), 'settled 0');
            const [kept] = await w.asOwner<{
              sure: string;
              payments: number;
            }>(
              `SELECT f.proof->>'sure' AS sure, cardinality(f.payments) AS payments FROM platform.bank_match_proofs f
                   JOIN platform.bank_reconciliation_matches m USING (tenant_id, environment_id, match_set) WHERE m.line_id=$1`,
              [named],
            );
            assert.deepEqual(kept, { sure: 'exact', payments: 1 });
            await f.write(COMPANY, DAY, [
              ['1010', 'D', 6611],
              ['4000', 'C', 6611],
            ]);
            assert.match(
              (await alone(await line(6611, 'NOBODY KNOWS')))!,
              /no name or number/u,
            );
            const big = await party('Tall Ship');
            await invoice(big, '6000');
            assert.match(
              (await alone(await line(600000, 'TALL SHIP')))!,
              /Above 5,000\.00 your company asks a person/u,
            );
            const less = await party('Small Craft');
            await invoice(less, '90');
            assert.match(
              (await alone(await line(8900, 'SMALL CRAFT')))!,
              /fits but for the difference/u,
            );
          },
        );

        await t.test(
          'over 200 open entries and 200 open invoices the answer is there in under a second',
          async () => {
            const many = await party('Many Berths');
            // Copies of one issued invoice: what is read, not how it came.
            const first = await invoice(many, '11.11');
            const table = w.table(`${NS}:entity.${MOORING}`);
            const [{ columns }] = (await w.asOwner<{ columns: string }>(
              `SELECT string_agg(quote_ident(column_name), ',') AS columns FROM information_schema.columns
                 WHERE table_schema='north_star_module' AND quote_ident(table_name)=split_part($1,'.',2) AND is_generated='NEVER' AND column_name<>'record_id'`,
              [table.name.replaceAll('"', '')],
            )) as [{ columns: string }];
            assert.ok(columns, 'the columns of the invoices were not found');
            const number = table.column(`${NS}:field.${MOORING}_number`);
            const balance = table.column(`${NS}:field.${MOORING}_balance`);
            await w.asOwner(
              `INSERT INTO ${table.name} (record_id, ${columns}) SELECT gen_random_uuid(), ${columns
                .split(',')
                .map((one) =>
                  one === number.replaceAll('"', '')
                    ? `'MI-9' || lpad(n::text, 5, '0')`
                    : one === balance.replaceAll('"', '')
                      ? `(100 + n)::numeric + 0.37`
                      : `x.${one}`,
                )
                .join(
                  ',',
                )} FROM ${table.name} x, generate_series(1, 240) n WHERE x.record_id=$1`,
              [first],
            );
            for (let n = 0; n < 210; n += 1)
              await f.write(COMPANY, DAY, [
                ['1010', 'D', 90000 + n],
                ['4000', 'C', 90000 + n],
              ]);
            const id = await line(30537, 'MANY BERTHS');
            await open(id);
            const began = performance.now();
            const { boxes, text: form } = await open(id);
            const took = performance.now() - began;
            assert.ok(boxes.length > 440, String(boxes.length));
            assert.match(form, /305\.37/u);
            assert.ok(took < 1000, `it took ${String(Math.round(took))} ms`);
          },
        );

        await t.test(
          'who may not make a payment is offered none, and is told that some are not among these',
          async () => {
            await g.holds('buyer', COMPANY, [
              `${NS}:permission.${PAID}_create`,
            ]);
            const own = await party('Quiet Bay');
            await invoice(own, '64');
            const { boxes, text: form } = await open(
              await line(6400, 'QUIET BAY'),
              'buyer',
            );
            assert.equal(
              boxes.filter(({ says }) => /not paid yet/u.test(says)).length,
              0,
              form.slice(-1500),
            );
            assert.match(form, /may not read or pay are not among these/u);
          },
        );
      },
    );
  },
);
