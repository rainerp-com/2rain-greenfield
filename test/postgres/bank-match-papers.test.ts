// postgres-suite: postgres-697 (estimate 209 s)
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
  draftSettlement,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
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
import {
  correctRate,
  runAfter,
  useOtherCurrencies,
} from '../helpers/other-currency.js';
import { PARTY_ACCOUNT } from '../helpers/bank-file-designs.js';
import { partyAccount, warnedIssue } from '../helpers/pay-file-designs.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import {
  MOORING,
  mooringInvoice,
  mooringPayment,
  neverPaid,
  PAID,
} from '../helpers/write-off-designs.js';

const SLIP = 'custom_slipway_invoice';
const UNAPPLY = 'custom_payment_use_archive';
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
    chain.push(
      mooringPayment(chain),
      partyAccount(),
      warnedIssue(PAID, 'customer'),
    );
    // A credit that writes off is used on invoices too, and is no payment.
    chain.push(neverPaid(chain), supplierTypes());
    // Invoices whose payment has to say one thing more than a press can fill in.
    chain.push({
      kind: 'changeSet',
      patches: openDocument(
        `${NS}:entity.${SLIP}`,
        'Slipway invoice',
        `${NS}:entity.party`,
        'SI',
      ),
    });
    const slipPayment = draftSettlement(booksAuthored(chain), 'Slip payment', {
      target: `${NS}:entity.${SLIP}`,
      applicationLabel: 'Slip use',
      prefix: 'SP',
      goesTo: 'bank',
    }) as unknown as { patches: Json[] };
    chain.push({
      kind: 'changeSet',
      patches: slipPayment.patches.map((patch) =>
        patch.kind === 'addRecordType' && patch.label === 'Slip payment'
          ? {
              ...patch,
              fields: [
                ...(patch.fields as Json[]),
                { label: 'How it was paid', type: 'text', required: true },
              ],
            }
          : patch,
      ),
    });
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
        const line = async (
          amount: number,
          words: string,
          day = DAY,
          account = bank,
          currency = 'CAD',
        ) => {
          const [made] = await w.asOwner<{ id: string }>(
            `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
                 first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
               SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,$7,'file','bank.csv',repeat(replace(gen_random_uuid()::text,'-',''),2),$3,$3,false,
                 1,0,gen_random_uuid(),gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$4 RETURNING *)
             INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
               SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,$7,i.import_id,1,$3,$5,$6 FROM i RETURNING line_id AS id`,
            [COMPANY, account, DAY, w.releaseId, amount, words, currency],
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
          type = MOORING,
          currency = 'CAD',
        ) => {
          const recordId = randomUUID();
          const own = (local: string) => `${NS}:field.${type}_${local}`;
          await g.done(`${type}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'Berth',
              [own('currency')]: currency,
              [own('document_date')]: day,
            },
            relations: { [`${NS}:relation.${type}_customer`]: customer },
          });
          await g.done(`${type}_lines_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [own('lines_line_number')]: '1',
              [own('lines_item')]: 'Berth',
              [own('lines_amount')]: amount,
            },
            relations: { [`${NS}:relation.${type}_lines_parent`]: recordId },
          });
          await w.issue(type, recordId);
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
              /<input type="checkbox" name="(ask:entries@[^"]+)"([^>]*) aria-label="([^"]*)"/gu,
            ),
          ].map(([, name, more, label]) => ({
            name: name!,
            ticked: / checked/u.test(more!),
            says: text(label!).trim(),
          }));
          return { text: text(html), boxes };
        };
        const review = async (
          id: string,
          names: readonly string[],
          more: Readonly<Record<string, string>> = {},
          actor?: string,
        ) => {
          const answer = await http(actor).post(linesAt, {
            stepButton: tie.actionId,
            stepRow: id,
            stepStage: 'review',
            'ask:entries': '',
            ...Object.fromEntries(names.map((name) => [name, '1'])),
            ...more,
          });
          return { ...answer, text: text(answer.html) };
        };
        const yes = async (
          at: string,
          html: string,
          stepKey?: string,
          actor?: string,
        ) =>
          text(
            (
              await http(actor).post(at, {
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

        const deeds: unknown[] = [];
        const alone = (
          id: string,
          no: string | null = null,
          /** What somebody does after it was read, and before the locks. */
          meanwhile?: () => Promise<unknown>,
        ) =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const [run] = await w.asOwner<{ id: string }>(
                `INSERT INTO platform.agent_runs(tenant_id,environment_id,run_id,company_id,owner_principal_id,seq,last_at,status,standing)
                   VALUES ($1,$2,gen_random_uuid(),$3,$4,0,0,'open','{}') RETURNING run_id AS id`,
                [view.tenantId, view.environmentId, COMPANY, view.principalId],
              );
              return w.app.runtime.matchItself(
                view as never,
                COMPANY,
                id,
                randomUUID(),
                {
                  runId: run!.id,
                  may: async (deed) => {
                    deeds.push(deed);
                    await meanwhile?.();
                    return no;
                  },
                },
              );
            },
          );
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
          'the text names another open invoice, or a longer name of somebody who owes nothing: it says so and ticks nothing',
          async () => {
            const own = await party('Long Quay');
            await party('Long Quay Marina');
            await invoice(own, '1200');
            await invoice(own, '330');
            const says = async (words: string) => {
              const { boxes, text: form } = await open(
                await line(33000, words),
              );
              return {
                form,
                ticked: boxes.filter(({ ticked }) => ticked).length,
                other: /Long Quay, (MI-\d+), not paid yet, 1,200\.00/u.exec(
                  boxes.map(({ says: one }) => one).join('\n'),
                )?.[1],
              };
            };
            const plain = await says('LONG QUAY');
            assert.equal(plain.ticked, 1, plain.form.slice(-1500));
            assert.ok(plain.other, plain.form.slice(-1500));
            const number = await says(`LONG QUAY ${plain.other}`);
            assert.match(
              number.form,
              new RegExp(
                `The text names ${plain.other}, which is open too`,
                'u',
              ),
            );
            assert.equal(number.ticked, 0);
            const longer = await says('LONG QUAY MARINA');
            assert.match(
              longer.form,
              /The text says Long Quay Marina, and what fits is of Long Quay\./u,
            );
            assert.equal(longer.ticked, 0);
          },
        );

        await t.test(
          'what the company allows as a difference is never more than the line itself',
          async () => {
            await invoice(await party('Penny Punt'), '3');
            const id = await line(50, 'PENNY PUNT');
            const { boxes } = await open(id);
            const right = await review(id, [
              boxes.find(({ says }) => /Penny Punt/u.test(says))!.name,
            ]);
            // A part of the invoice, not 3.00 with 2.50 given away.
            assert.match(right.text, /0\.50 2\.50/u, right.text.slice(-1200));
            assert.doesNotMatch(right.text, /The difference of/u);
          },
        );

        await t.test(
          'one line pays forty of forty-two equal invoices: what is kept of the reading fits',
          async () => {
            const own = await party('Daily Ferry');
            for (let n = 0; n < 42; n += 1) await invoice(own, '10');
            const id = await line(40000, 'DAILY FERRY');
            const { review: right, done } = await press(id);
            assert.match(right.text, /A payment of 400\.00 from Daily Ferry/u);
            assert.match(done, /The line is matched/u, done.slice(-1500));
            const [kept] = await w.asOwner<{ first: number; others: string }>(
              `SELECT jsonb_array_length(f.proof#>'{answers,0,parts}') AS first, f.proof#>>'{answers,1}' AS others FROM platform.bank_match_proofs f
                 JOIN platform.bank_reconciliation_matches m USING (tenant_id, environment_id, match_set) WHERE m.line_id=$1`,
              [id],
            );
            assert.equal(kept!.first, 40);
            assert.deepEqual(JSON.parse(kept!.others), {
              count: 40,
              sum: 40000,
              difference: 0,
            });
          },
        );

        await t.test(
          'the use of the payment is refused after it was made: nothing of the press stays',
          async () => {
            const paper = await invoice(await party('Broken Oar'), '610');
            const id = await line(61000, 'BROKEN OAR');
            const { boxes } = await open(id);
            const right = await review(
              id,
              boxes.filter(({ ticked }) => ticked).map(({ name }) => name),
            );
            const { name } = w.table(`${NS}:entity.custom_payment_use`);
            await w.asOwner(
              `CREATE FUNCTION public.no_use() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'openItem.recordChanged'; END $$`,
            );
            await w.asOwner(
              `CREATE TRIGGER no_use BEFORE INSERT ON ${name} FOR EACH ROW EXECUTE FUNCTION public.no_use()`,
            );
            const [entries, books, made] = [
              await w.entries(),
              await w.books(),
              await payments(),
            ];
            const refused = await yes(linesAt, right.html);
            assert.match(
              refused,
              /Something changed since you looked/u,
              refused.slice(-1500),
            );
            assert.equal(await w.entries(), entries);
            assert.deepEqual(await w.books(), books);
            assert.deepEqual(await payments(), made);
            assert.equal(await mooring(paper), 'open 610');
            await w.asOwner(`DROP TRIGGER no_use ON ${name}`);
            assert.match((await press(id)).done, /The line is matched/u);
            assert.equal(await mooring(paper), 'settled 0');
          },
        );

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
          'beside a press somebody makes its invoice void, or takes an older payment of that customer off: one after the other, never half',
          async () => {
            const own = await party('Side Channel');
            /** Pressed by somebody else, as it stands now; whether it was done. */
            const other = async (
              type: string,
              recordId: string,
              step: string,
              args: Json = {},
            ) => {
              const { rows } = await w.pool.query<{ revision: number }>(
                `SELECT revision::int AS revision FROM ${w.table(`${NS}:entity.${type}`).name} WHERE record_id=$1`,
                [recordId],
              );
              return () =>
                w.world
                  .invoke(step, {
                    recordId,
                    expectedRevision: rows[0]!.revision,
                    arguments: args,
                  } as never)
                  .then(
                    ({ outcome }) => outcome === 'succeeded',
                    () => false,
                  );
            };
            for (let round = 0; round < 4; round += 1) {
              const paper = await invoice(own, String(510 + round));
              const id = await line(51000 + round * 100, 'SIDE CHANNEL');
              const { boxes } = await open(id);
              const right = await review(
                id,
                boxes.filter(({ ticked }) => ticked).map(({ name }) => name),
              );
              const gone = await other(
                MOORING,
                paper,
                `${MOORING}_action_void`,
              );
              const at = await w.entries();
              const [done, voided] = await Promise.all([
                yes(linesAt, right.html),
                gone(),
              ]);
              const matched = /The line is matched/u.test(done);
              assert.notEqual(matched, voided, done.slice(-1500));
              assert.equal(await w.entries(), at + 1);
              assert.equal(
                (await mooring(paper)).split(' ')[0],
                matched ? 'settled' : 'void',
              );
            }
            const [first] = [await invoice(own, '720')];
            const { done } = await press(await line(72000, 'SIDE CHANNEL'));
            assert.match(done, /The line is matched/u, done.slice(-1500));
            const use = w.table(`${NS}:entity.custom_payment_use`);
            const { rows } = await w.pool.query<{ id: string; paid: string }>(
              `SELECT record_id AS id, ${use.column(`${NS}:relation.custom_payment_use_receipt`)} AS paid FROM ${use.name}
                WHERE ${use.column(`${NS}:relation.custom_payment_use_invoice`)}=$1 AND archived_at IS NULL`,
              [first],
            );
            const second = await invoice(own, '730');
            const id = await line(73000, 'SIDE CHANNEL');
            const { boxes } = await open(id);
            const right = await review(
              id,
              boxes.filter(({ ticked }) => ticked).map(({ name }) => name),
            );
            const off = await other(PAID, rows[0]!.paid, UNAPPLY, {
              applicationIds: [rows[0]!.id],
            });
            const [matched, taken] = await Promise.all([
              yes(linesAt, right.html),
              off(),
            ]);
            assert.match(matched, /The line is matched/u, matched.slice(-1500));
            assert.equal(taken, true);
            assert.equal(await mooring(first), 'open 720');
            assert.equal(await mooring(second), 'settled 0');
          },
        );

        await t.test(
          'by itself only what fits exactly; anything else waits with its reason',
          async () => {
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
          'AI-WARNS-1: a warning on the payment is read by a person: by itself the line waits with the words, and its form shows them',
          async () => {
            const own = await party('Moved Wharf');
            const paper = await invoice(own, '641');
            const id = await line(64100, 'MOVED WHARF');
            const calm = await open(id);
            const ticked = calm.boxes
              .filter((one) => one.ticked)
              .map(({ name }) => name);
            assert.doesNotMatch(
              (await review(id, ticked)).text,
              /was changed on/u,
            );
            await g.done('party_update', {
              recordId: own,
              expectedRevision: 1,
              patch: { [PARTY_ACCOUNT]: '00-3333333-33' },
            });
            const at = await w.entries();
            assert.match(
              (await alone(id)) ?? 'AI-WARNS-1: matched past a warning',
              /A person has to read a warning first\. “Bank account” of .* was changed on/u,
            );
            assert.equal(await w.entries(), at);
            const read = await review(id, ticked);
            assert.match(
              read.text,
              /“Bank account” of .* was changed on .* You can still confirm\. A payment of 641\.00/u,
              'AI-WARNS-1: the form of a match says no warning',
            );
            // Reading did nothing; the person's own yes does it.
            assert.equal(await w.entries(), at);
            assert.match(await yes(linesAt, read.html), /matched/u);
            assert.equal(await mooring(paper), 'settled 0');
          },
        );

        await t.test(
          'by itself the answer is found again behind the locks: a second one that came meanwhile is asked about',
          async () => {
            const own = await party('Second Thought');
            const paper = await invoice(own, '388');
            const id = await line(38800, 'SECOND THOUGHT');
            const at = await w.entries();
            const answer = await alone(id, null, () => invoice(own, '388'));
            assert.equal(
              answer,
              'Something changed since it was looked at.',
              'it was booked though a second answer had come',
            );
            // Only the other invoice.
            assert.equal(await w.entries(), at + 1);
            assert.equal(await mooring(paper), 'open 388');
          },
        );

        await t.test(
          'an open invoice whose payment needs more than a press can fill in is told, and nothing beside it is exact',
          async () => {
            const own = await party('Dry Dock');
            await invoice(own, '905');
            const id = await line(90500, 'DRY DOCK');
            assert.match((await open(id)).text, /It fits/u);
            await invoice(own, '905', before(50), SLIP);
            assert.match(
              (await open(id)).text,
              /their payment needs more than a match can fill in/u,
            );
            assert.match(
              (await alone(id))!,
              /You do not see everything that is open/u,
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

        /** An entry nobody has a paper for: so much came to that account. */
        const entryAlone = (
          account: string,
          amount: number,
          currency = 'CAD',
        ) =>
          w.asOwner(
            `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,$6,$4,$5,NULL) FROM set_config('north_star.ledger_entry_written','',true)`,
            [
              w.releaseId,
              COMPANY,
              JSON.stringify({ civil: DAY }),
              JSON.stringify([
                { accountId: account, side: 'D', amount },
                {
                  accountId: w.accounts.get(`${COMPANY} 4000`),
                  side: 'C',
                  amount,
                },
              ]),
              JSON.stringify({
                operationReceiptId: randomUUID(),
                entryOrdinal: 1,
              }),
              currency,
            ],
          );
        // The page itself is shown to who may read the journals.
        const READS = ['legal_entity_read', 'bookkeeping_draft_read'];
        const RECONCILE = [...READS, 'bookkeeping_bank_reconcile'];
        /** A line of 1.50 less than its entry, matched by who holds only the right of the bank;
         * and what who has the tick of the month reads of the whole of it, and of a difference. */
        const byRight = async (
          account: string,
          currency: string,
          cents: number,
          worth: RegExp | null,
        ) => {
          const whole = `${String(cents / 100)}.00`;
          const pressed = async (words: string, amount: number) => {
            await entryAlone(account, cents, currency);
            const id = await line(amount, words, DAY, account, currency);
            const names = async () =>
              (await open(id, 'buyer')).boxes
                .filter(
                  ({ says }) => /Entry/u.test(says) && says.includes(whole),
                )
                .slice(0, 1)
                .map(({ name }) => name);
            return {
              id,
              names,
              read: async () => review(id, await names(), {}, 'buyer'),
            };
          };
          const short = await pressed(`SHORT ${currency}`, cents - 150);
          await g.holdsOnly('buyer', null, READS);
          assert.deepEqual(
            await short.names(),
            [],
            'a line shown without a right',
          );
          await g.holdsOnly('buyer', null, RECONCILE);
          const read = await short.read();
          assert.match(
            read.text,
            worth ??
              /The difference of 1\.50 is booked on 6000 Rent, dated [\d-]+\. The whole match/u,
            `who may match cannot: ${read.text}`,
          );
          const at = await w.entries();
          assert.match(
            await yes(linesAt, read.html, undefined, 'buyer'),
            /The line is matched/u,
          );
          assert.equal(await w.entries(), at + 1);

          const even = await pressed(`EVEN ${currency}`, cents);
          // The tick alone opens the figure of a match, and of nothing else.
          const ticks = await g.holdsOnly('buyer', COMPANY, READS, [
            'prepareMonth',
          ]);
          const told = (operation: string) =>
            w.asOwner(
              "SELECT platform.currency_worth_read($1,$2,$3,1.5,$4) FROM set_config('north_star.principal_id',$5,true)",
              [
                COMPANY,
                currency,
                DAY,
                `${NS}:operation.bookkeeping_bank_${operation}`,
                ticks,
              ],
            );
          await told('match');
          for (const other of ['line_post', 'deposit'])
            await assert.rejects(told(other), /ledger\.unavailable/u, other);
          // Its page is shown to a role that has the button by name beside the tick.
          await g.holdsOnly('buyer', COMPANY, RECONCILE, ['prepareMonth']);
          const seen = await even.read();
          assert.match(
            seen.text,
            /Nothing is written into the books/u,
            seen.text,
          );
          // The code stands beside the figures only where it is another currency.
          assert.equal(
            /Matched, USD Left after it, USD/u.test(seen.text),
            worth !== null,
          );
          // The tick books no difference, as before, in any currency.
          const kept = await pressed(`KEPT ${currency}`, cents - 150);
          assert.match((await kept.read()).text, /your role does not do that/u);
          assert.equal(await w.entries(), at + 3);
        };
        await t.test(
          'CURRENCY-1: who holds only the right of the bank matches with a small difference, and is told none by the tick, in a company of one currency',
          () => byRight(bank, 'CAD', 8100, null),
        );

        await t.test(
          'CURRENCY-1: a line in dollars says its rate and what the invoice loses before the yes, and another rate since is told',
          async () => {
            const dollars = randomUUID();
            await useOtherCurrencies(
              w.pool,
              COMPANY,
              {
                USD: [
                  [before(50), '1.35'],
                  [DAY, '1.3'],
                ],
              },
              { accounts: { '1020': [dollars, 'USD'] } },
            );
            const own = await party('Harbour of Dollars');
            const paper = await invoice(
              own,
              '1000',
              before(50),
              MOORING,
              'USD',
            );
            const id = await line(100000, 'IN DOLLARS', DAY, dollars, 'USD');
            const ticked = async () =>
              (await open(id)).boxes
                .filter((one) => one.ticked)
                .map(({ name }) => name);
            const at = await w.entries();
            const first = await review(id, await ticked());
            // 1,000.00 came in at 1.35 and is paid at 1.30.
            assert.match(
              first.text,
              /USD 1000\.00 at 1\.3 of [\d-]+: CAD 1300\.00\. Loss CAD 50\.00, on 7200/u,
            );
            assert.equal(await w.entries(), at, 'the look left something');
            assert.equal(await mooring(paper), 'open 1000');
            await correctRate(w.pool, COMPANY, 'USD', DAY, '1.29');
            const late = await yes(linesAt, first.html);
            assert.doesNotMatch(late, /The line is matched/u, late);
            assert.equal(await w.entries(), at, 'booked at a rate nobody read');
            const again = await review(id, await ticked());
            assert.match(
              again.text,
              /at 1\.29 of [\d-]+: CAD 1290\.00\. Loss CAD 60\.00, on 7200/u,
            );
            const done = await yes(linesAt, again.html);
            assert.match(done, /The line is matched/u, done);
            assert.equal(await mooring(paper), 'settled 0');
            const [net] = await w.asOwner<{ net: string }>(
              `SELECT sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END)::text AS net
                 FROM platform.ledger_lines l JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
                WHERE l.company_id=$1 AND a.account_code='7200'`,
              [COMPANY],
            );
            assert.equal(net!.net, '6000');
          },
        );

        const dollarsAt = async () =>
          (
            await w.asOwner<{ id: string }>(
              "SELECT account_id AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='1020'",
              [COMPANY],
            )
          )[0]!.id;
        /** What each account holds at home, those with nothing left out. */
        const held = async () =>
          Object.fromEntries(
            (
              await w.asOwner<{ code: string; home: string }>(
                `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END)::text AS home
                   FROM platform.ledger_lines l JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
                  WHERE l.company_id=$1 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END)<>0 ORDER BY 1`,
                [COMPANY],
              )
            ).map(({ code, home }) => [code, Number(home)]),
          );
        /** What moved since, by account. */
        const moved = async (was: Readonly<Record<string, number>>) => {
          const now = await held();
          return Object.fromEntries(
            [...new Set([...Object.keys(was), ...Object.keys(now)])]
              .sort()
              .map((code) => [code, (now[code] ?? 0) - (was[code] ?? 0)])
              .filter(([, by]) => by !== 0),
          );
        };
        const tickedOf = async (id: string) =>
          (await open(id)).boxes
            .filter((one) => one.ticked)
            .map(({ name }) => name);
        const rate = (to: string) =>
          correctRate(w.pool, COMPANY, 'USD', DAY, to);
        /** The press, with another rate typed after its last look. */
        const lateOn = async (id: string, to: string) => {
          const names = await tickedOf(id);
          assert.ok(names.length, 'nothing is ticked');
          return runAfter(
            w.app.runtime,
            'matchLine',
            { company: COMPANY, rowId: id },
            {
              entries: names
                .map((name) => name.slice('ask:entries@'.length))
                .join(','),
            },
            () => rate(to),
          );
        };

        await t.test(
          'CURRENCY-1: a rate typed after the last look books nothing: a paper with a fee, and the undo to the cent',
          async () => {
            await rate('1.3');
            const own = await party('Fee of Dollars');
            const paper = await invoice(own, '400', before(50), MOORING, 'USD');
            // 398.00 arrived; 2.00 stayed with the bank.
            const id = await line(
              39800,
              'FEE OF DOLLARS',
              DAY,
              await dollarsAt(),
              'USD',
            );
            const at = await w.entries();
            const was = await held();
            const late = await lateOn(id, '1.28');
            assert.equal(
              await w.entries(),
              at,
              'a paper was paid at a rate that nobody read',
            );
            assert.equal(late.kind, 'refused', late.says);
            assert.match(
              late.says,
              /changed since you read it.*USD 400\.00 at 1\.28 of [\d-]+: CAD 512\.00\. Loss CAD 28\.00, on 7200/u,
            );
            assert.equal(await mooring(paper), 'open 400');
            const read = await review(id, await tickedOf(id));
            // The difference says its rate as the payment does.
            assert.match(
              read.text,
              /The difference of USD 2\.00 is booked on 6000 Rent, dated [\d-]+\. USD 2\.00 at 1\.28 of [\d-]+: CAD 2\.56\./u,
            );
            const done = await yes(linesAt, read.html);
            assert.match(done, /The line is matched/u, done);
            assert.equal(await mooring(paper), 'settled 0');
            // 512.00 came for 540.00; 2.56 of it is the fee.
            assert.deepEqual(await moved(was), {
              '1020': 50944,
              '1100': -54000,
              '6000': 256,
              '7200': 2800,
            });
            // Whatever the rate is by then, each goes back at its own cents.
            await rate('1.4');
            const back = await undoOf('FEE OF DOLLARS');
            assert.match(
              await yes(matchesAt, back.html),
              /The match is undone/u,
            );
            assert.deepEqual(await moved(was), {});
            assert.equal(await mooring(paper), 'open 400');
          },
        );

        await t.test(
          'CURRENCY-1: a small difference beside an entry alone says its rate and is bound to it',
          async () => {
            await rate('1.3');
            const dollars = await dollarsAt();
            await entryAlone(dollars, 7000, 'USD');
            const id = await line(6850, 'ALONE', DAY, dollars, 'USD');
            const { boxes } = await open(id);
            const names = boxes
              .filter(({ says }) => /Entry/u.test(says) && /70\.00/u.test(says))
              .map(({ name }) => name);
            assert.equal(names.length, 1, JSON.stringify(boxes));
            const at = await w.entries();
            const late = await runAfter(
              w.app.runtime,
              'matchLine',
              { company: COMPANY, rowId: id },
              { entries: names[0]!.slice('ask:entries@'.length) },
              () => rate('1.2'),
            );
            assert.equal(
              await w.entries(),
              at,
              'a difference was booked at a rate that nobody read',
            );
            assert.match(
              late.says,
              /changed since you read it.*USD 1\.50 at 1\.2 of [\d-]+: CAD 1\.80\./u,
            );
            const read = await review(id, names);
            assert.match(
              read.text,
              /The difference of USD 1\.50 is booked on 6000 Rent, dated [\d-]+\. USD 1\.50 at 1\.2 of [\d-]+: CAD 1\.80\./u,
            );
            assert.match(await yes(linesAt, read.html), /The line is matched/u);
            assert.equal(await w.entries(), at + 1);
          },
        );

        await t.test(
          'CURRENCY-1: the same in dollars, where the difference says its rate',
          async () => {
            await rate('1.3');
            await byRight(
              await dollarsAt(),
              'USD',
              8200,
              /The difference of USD 1\.50 is booked on 6000 Rent, dated [\d-]+\. USD 1\.50 at 1\.3 of [\d-]+: CAD 1\.95\./u,
            );
          },
        );

        await t.test(
          'CURRENCY-1: money between two own accounts in dollars, from a line, is bound to the rate that was read',
          async () => {
            await rate('1.3');
            const second = randomUUID();
            await w.asOwner(
              "SELECT north_star_internal.ledger_put_account($1,$2,'1021','northstar.ledger:role.cash','Second in USD',true)",
              [COMPANY, second],
            );
            await w.asOwner(
              "UPDATE platform.ledger_accounts SET takes_currency='USD' WHERE account_id=$1",
              [second],
            );
            const out = await line(
              -250000,
              'TO THE SECOND',
              DAY,
              await dollarsAt(),
              'USD',
            );
            await line(250000, 'FROM THE FIRST', DAY, second, 'USD');
            const names = (await open(out)).boxes
              .filter(({ says }) => /your account 1021/u.test(says))
              .map(({ name }) => name);
            assert.equal(names.length, 1);
            const at = await w.entries();
            const was = await held();
            const late = await runAfter(
              w.app.runtime,
              'matchLine',
              { company: COMPANY, rowId: out },
              { entries: names[0]!.slice('ask:entries@'.length) },
              () => rate('1.31'),
            );
            assert.equal(
              await w.entries(),
              at,
              'own money was booked at a rate that nobody read',
            );
            assert.match(
              late.says,
              /changed since you read it.*USD 2500\.00 at 1\.31 of [\d-]+: CAD 3275\.00\./u,
            );
            const read = await review(out, names);
            assert.match(read.text, /at 1\.31 of [\d-]+: CAD 3275\.00\./u);
            assert.match(
              await yes(linesAt, read.html),
              /Both lines are matched/u,
            );
            assert.deepEqual(await moved(was), {
              '1020': -327500,
              '1021': 327500,
            });
          },
        );

        await t.test(
          'CURRENCY-1: a line in the money of the books is tried beforehand for the warning of the company alone, and nothing is said of a rate',
          async () => {
            const own = await party('Plain Water');
            await invoice(own, '77');
            const id = await line(7700, 'PLAIN WATER');
            const names = await tickedOf(id);
            const gateway = w.app.runtime.operationGateway;
            const real = gateway.prepareIssueConfirmation;
            let tried = 0;
            gateway.prepareIssueConfirmation = function (...args) {
              tried += 1;
              return real.apply(this, args);
            };
            try {
              const read = await review(id, names);
              assert.match(read.text, /A payment of 77\.00/u);
              // AI-WARNS-1: what stands on the Issue of this type is asked of the payment itself.
              assert.equal(tried, 1, 'the press was tried for something else');
              assert.doesNotMatch(read.text, /\bat 1\b|Gain|Loss/u);
            } finally {
              gateway.prepareIssueConfirmation = real;
            }
          },
        );
      },
    );
  },
);
