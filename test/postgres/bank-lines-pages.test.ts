// postgres-suite: postgres-824 (estimate 110 s)
/**
 * BANK-LINES-1 on real pages: a company puts four buttons and two lists on a record
 * type no line of the program knows, brings a statement in from a file, is asked what
 * nobody can tell, sees the lines, takes the statement back, and starts to compare.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  BANK_LINES,
  BANK_LINES_SOURCE,
  BANK_STATEMENTS,
  BANK_STATEMENTS_SOURCE,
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
import {
  bookButton,
  booksGaps,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  firstOf,
  type Json,
  today,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import { textPdf } from '../helpers/text-pdf.js';

const STATEMENTS = 'northstar.app:surface.custom_statements_and_balances_list';
const BUTTONS = [
  ['nameStatementAccount', 'Has statements'],
  ['bringInStatement', 'New statement'],
  ['startFromLines', 'Compare'],
  ['moveMoney', 'Between accounts'],
  // An act of the part "Bank": it says before its yes what 294 says there.
  ['discardReconciliation', 'Throw it away'],
] as const;
/** As the maker of a card writes it: with a reference to an unknown bank. */
const ofxOf = (
  lines: readonly (readonly [string, string, string, string])[],
  balance: string,
  more = { tag: 'CCSTMTRS', currency: 'CAD', on: '20260430' },
) =>
  `OFXHEADER:100\r\nDATA:OFXSGML\r\n\r\n<OFX><${more.tag}><CURDEF>${more.currency}<BANKTRANLIST><DTSTART>20260401<DTEND>20260430\r\n${lines.map(([day, amount, id, name]) => `<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${day}<TRNAMT>${amount}<FITID>${id}<NAME>${name}</STMTTRN>`).join('\r\n')}\r\n</BANKTRANLIST><LEDGERBAL><BALAMT>${balance}<DTASOF>${more.on}</LEDGERBAL></${more.tag}></OFX>\r\n`;

test(
  'statements by the buttons of a company',
  { timeout: 600_000 },
  async (t) => {
    const made = Object.fromEntries(
      BUTTONS.map(([kind, label]) => [
        kind,
        bookButton([logType], LOG, kind, label, 'Yes'),
      ]),
    );
    const lists = [BANK_LINES_SOURCE, BANK_STATEMENTS_SOURCE].map((source) =>
      readyList(source)(booksAuthored([logType]) as never),
    );
    const onRow = allPopupOptions(
      booksAuthored([logType, ...lists]) as never,
    ).find(
      ({ surface, engine }) =>
        surface === STATEMENTS && engine?.kind === 'takeStatementBack',
    );
    assert.ok(onRow, 'a statement cannot be taken back from its row');
    const back = popupCommand([onRow], {
      option: popupOptionId(onRow),
      inputs: onRow.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
      label: 'Wrong one',
      yes: 'Yes',
    });
    let asked = 0;
    let clean = true;
    let reply = {};
    await withMonthlyBooks(
      'bank-lines-pages',
      [
        logType,
        ...Object.values(made).map(({ button }) => button),
        ...lists,
        back as unknown as Json,
      ],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const record = await g.log('Low tide');
        const press = (kind: string, more = {}) =>
          g.at(LOG, record, made[kind]!.actionId, more);
        /** The form of a file as a browser sends it. */
        const send = async (
          typed: Readonly<Record<string, string>>,
          file?: string | Uint8Array<ArrayBuffer>,
          actor = 'manager',
          name = 'may.csv',
        ) => {
          const form = new FormData();
          for (const [name, value] of Object.entries({
            stepButton: made.bringInStatement!.actionId,
            stepStage: 'review',
            ...Object.fromEntries(
              Object.entries(typed).map(([id, value]) => [
                id.includes(':') ? id : `ask:${id}`,
                value,
              ]),
            ),
          }))
            form.set(name, value);
          if (file !== undefined)
            form.set('file:file', new Blob([file], { type: 'text/csv' }), name);
          const answer = await fetch(
            new URL(press('bringInStatement').path, w.app.baseUrl),
            {
              method: 'POST',
              redirect: 'manual',
              headers: {
                cookie: `northstar-demo-actor=${actor}`,
                origin: new URL(w.app.baseUrl).origin,
              },
              body: form,
            },
          );
          const html = await answer.text();
          return {
            status: answer.status,
            html,
            text: html.replaceAll(/<[^>]*>/gu, ' ').replaceAll(/\s+/gu, ' '),
          };
        };
        const lines = async (actor = 'manager') =>
          w.app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            (view) =>
              readSourceView(
                w.app.runtime.queryGateway,
                view as never,
                'northstar.app:surface.custom_bank_lines_list',
                'All',
                COMPANY,
              ),
          );
        const account = (code: string, name: string) =>
          w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [COMPANY, randomUUID(), code, 'northstar.ledger:role.cash', name],
          );
        const base = { company: COMPANY, account: '1010', currency: 'cad' };
        const may =
          'Account 7,,,\r\nWhen,What,Out,In\r\n03/14/2026,Rope,"1,250.10",\r\n03/15/2026,Hire,,900.00\r\n03/15/2026,Hire,,900.00\r\n';
        const columns = {
          day: 'When',
          days: 'monthFirst',
          words: 'What',
          out: 'Out',
          in: 'In',
          numbers: 'dot',
        };

        await t.test(
          'the file is read, its columns are proposed, and one yes brings it in',
          async () => {
            const first = await send(base, may);
            assert.equal(first.status, 422, first.text.slice(0, 600));
            assert.match(first.text, /Look where each column goes/u);
            assert.match(first.html, /<option value="When" selected>/u);
            assert.match(first.html, /<option value="monthFirst" selected>/u);
            const held = engineForm(first.html, 'ask')['ask:file']!;
            assert.match(held, /^[0-9a-f-]{36} may\.csv$/u);
            const review = await send({ ...base, file: held, ...columns });
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(review.text, /New lines 3/u);
            assert.match(review.text, /1 lines, 1,250\.10/u);
            assert.equal(
              (await lines()).rows.length,
              0,
              'the review kept lines',
            );
            const key = randomUUID();
            const both = await Promise.all([
              press('bringInStatement').yes(review, key),
              press('bringInStatement').yes(review, key),
            ]);
            assert.ok(
              both.some(({ text }) => /3 lines came in/u.test(text)),
              both.map(({ text }) => text.slice(0, 500)).join('\n'),
            );
            assert.deepEqual(
              (await lines()).rows
                .map(({ text }) => [
                  text[BANK_LINES.words],
                  text[BANK_LINES.amount],
                ])
                .sort(),
              [
                ['Hire', '900.00 CAD'],
                ['Hire', '900.00 CAD'],
                ['Rope', '-1,250.10 CAD'],
              ],
            );
          },
        );

        await t.test(
          'the columns are remembered, and the same file brings nothing',
          async () => {
            const again = await send(base, may);
            assert.equal(again.status, 200, again.text.slice(0, 600));
            assert.match(again.text, /Nothing in this file is new/u);
          },
        );

        await t.test(
          'what nobody can tell is asked, with a tick for each exception',
          async () => {
            const next =
              'When,What,Out,In\r\n03/15/2026,Hire,,900.00\r\n03/15/2026,Hire,,900.00\r\n03/20/2026,Oil,44.00,\r\n';
            const asked = await send(base, next);
            assert.equal(asked.status, 422);
            assert.match(asked.text, /look like lines that are here/u);
            assert.equal(
              [...asked.html.matchAll(/type="checkbox" name="ask:againBut@/gu)]
                .length,
              2,
            );
            const held = engineForm(asked.html, 'ask')['ask:file']!;
            const review = await send({
              ...base,
              file: held,
              again: 'same',
              againBut: '',
              'ask:againBut@1': 'yes',
            });
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(review.text, /New lines 2/u);
            assert.match(
              (await press('bringInStatement').yes(review)).text,
              /2 lines came in\. 1 were here/u,
            );
            assert.equal((await lines()).rows.length, 5);
          },
        );

        await t.test(
          'refused in words: a wrong file, one too large, an account without statements',
          async () => {
            const row = await send(
              { ...base, ...columns },
              'When,What,Out,In\r\n03/40/2026,Oil,1.00,\r\n',
            );
            assert.match(row.text, /Row 2: “03\/40\/2026” is no day/u);
            const large = await send(base, 'x'.repeat(4 * 1024 * 1024 + 1));
            assert.match(large.text, /larger than 4 MB/u);
            await w.asOwner(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [
                COMPANY,
                randomUUID(),
                '2150',
                'northstar.ledger:role.other_current_liability',
                'Fuel card',
              ],
            );
            const none = await send({ ...base, account: '2150' }, may);
            assert.doesNotMatch(none.text, /New lines/u);
          },
        );

        await t.test(
          'an account that owes is named, and a balance is what is owed',
          async () => {
            const name = press('nameStatementAccount');
            const review = await name.review({
              company: COMPANY,
              account: '2150',
              takes: 'yes',
            });
            assert.equal(review.status, 200, review.text.slice(0, 500));
            assert.match((await name.yes(review)).text, /It is done/u);
            const card =
              'Date,Description,Amount\r\n2026-03-04,Diesel,80.00\r\n2026-03-09,Paid,-50.00\r\n';
            const on = { ...base, account: '2150' };
            const first = await send(on, card);
            assert.match(first.html, /<option value="out" selected>/u);
            const held = engineForm(first.html, 'ask')['ask:file']!;
            const as = {
              ...on,
              file: held,
              day: 'Date',
              days: 'yearFirst',
              words: 'Description',
              amount: 'Amount',
              sign: 'out',
              numbers: 'dot',
              opening: '0',
            };
            const wrong = await send({ ...as, closing: '40' });
            assert.match(wrong.text, /-10\.00 is missing|10\.00 is missing/u);
            // CARD-1: both balances are asked, and that there are none is an answer.
            const half = await send({ ...as, closing: '' });
            assert.match(half.text, /Fill in both balances of the statement/u);
            const both = await send({ ...as, opening: 'none', closing: '30' });
            assert.match(both.text, /Take one of the two away/u);
            const unchecked = await send({ ...as, opening: 'None' });
            assert.equal(unchecked.status, 200, unchecked.text.slice(0, 900));
            assert.match(
              unchecked.text,
              /The statement stands as not checked/u,
            );
            const right = await send({ ...as, closing: '30.00' });
            assert.equal(right.status, 200, right.text.slice(0, 900));
            assert.doesNotMatch(right.text, /not checked/u);
            assert.match(
              (await press('bringInStatement').yes(right)).text,
              /2 lines came in/u,
            );
            const compare = press('startFromLines');
            const started = await compare.review({
              ...on,
              from: '2026-03-01',
              to: '2026-03-31',
              opening: '0',
              closing: '30',
            });
            assert.equal(started.status, 200, started.text.slice(0, 900));
            assert.match(
              (await compare.yes(started)).text,
              /The reconciliation is started/u,
            );
          },
        );

        await t.test(
          'OFX asks for no column: it shows its signs and its balance, and both can be turned',
          async () => {
            const on = { ...base, account: '2150' };
            const file = ofxOf(
              [
                ['20260402120000[-5:EST]', '-12.40', 'F1', 'Tea &amp; Co'],
                ['20260407', '-88.00', 'F2', 'Diesel'],
                ['20260420', '30.00', 'F3', 'Payment'],
              ],
              '-100.40',
            );
            const first = await send(on, file, 'manager', 'april.ofx');
            assert.equal(first.status, 422, first.text.slice(0, 600));
            assert.match(first.text, /2 lines, 100\.40/u);
            assert.match(first.text, /1 lines, 30\.00/u);
            assert.doesNotMatch(first.text, /Column of the day/u);
            const form = engineForm(first.html, 'ask');
            // Below nothing in the file is what is owed on the paper.
            assert.equal(form['ask:closing'], '100.40');
            const as = {
              ...on,
              file: form['ask:file']!,
              sign: 'in',
              closing: '100.40',
            };
            const wrong = await send({ ...as, opening: '29' });
            assert.match(wrong.text, /1\.00 is missing/u);
            // A thousand that is typed with a mark is asked, not read as one.
            const thousand = await send({ ...as, opening: '1,030' });
            assert.match(thousand.text, /“1,030” can be read two ways/u);
            const review = await send({ ...as, opening: '30' });
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(review.text, /Owed at the end, CAD 100\.40/u);
            assert.match(review.text, /Tea & Co|Tea &amp; Co/u);
            // Turned round: what stood under money out stands under money in.
            const turned = await send({
              ...as,
              sign: 'out',
              opening: '100.40',
              closing: '30',
            });
            assert.match(turned.text, /Money in, CAD 2 lines, 100\.40/u);
            assert.match(
              (await press('bringInStatement').yes(review)).text,
              /3 lines came in/u,
            );
            const again = await send(
              { ...on, sign: 'in', opening: '30', closing: '100.40' },
              file,
            );
            assert.match(again.text, /Nothing in this file is new/u);
          },
        );

        await t.test(
          'OFX that is not clear is asked, and what is wrong is refused in words',
          async () => {
            const on = { ...base, account: '2150' };
            const one = [['20260428', '-1.00', 'G1', 'Stamp']] as const;
            const above = await send(on, ofxOf(one, '101.40'));
            assert.equal(engineForm(above.html, 'ask')['ask:closing'], '');
            assert.match(above.text, /as the file writes it 101\.40/u);
            const later = await send(
              on,
              ofxOf(one, '-101.40', {
                tag: 'CCSTMTRS',
                currency: 'CAD',
                on: '20260505',
              }),
            );
            assert.equal(engineForm(later.html, 'ask')['ask:closing'], '');
            const other = await send(
              on,
              ofxOf(one, '-1', {
                tag: 'STMTRS',
                currency: 'USD',
                on: '20260430',
              }),
            );
            assert.match(other.text, /This file is in USD, not in CAD/u);
            const cut = await send(on, ofxOf(one, '-1').slice(0, 200));
            assert.match(cut.text, /ends before its end/u);
          },
        );

        await t.test(
          'a PDF is read, never called certain, and refused where it does not add up',
          async () => {
            const on = { ...base, account: '1010' };
            const paper = Uint8Array.from(textPdf(['June']));
            const line = (day: string, words: string, amount: string) => ({
              day,
              words,
              amount,
            });
            const june = {
              accounts: 1,
              currency: 'CAD',
              opening: '500.00',
              closing: '430.00',
              lines: [
                line('2026-06-02', 'Net repair', '-90.00'),
                line('2026-06-09', 'Deposit', '20.00'),
              ],
            };
            reply = june;
            const first = await send(on, paper, 'manager', 'june.pdf');
            assert.equal(asked, 1);
            assert.match(first.text, /The AI read this paper/u);
            assert.match(first.text, /1 lines, 90\.00/u);
            const form = engineForm(first.html, 'ask');
            assert.equal(form['ask:opening'], '500.00');
            assert.equal(form['ask:closing'], '430.00');
            const as = {
              ...on,
              file: form['ask:file']!,
              sign: 'in',
              opening: '500.00',
              closing: '430.00',
            };
            const came = (await lines()).rows.length;
            const less = await send({ ...as, closing: '425.50' });
            assert.match(less.text, /-4\.50 is missing between them/u);
            assert.equal(engineForm(less.html, 'review').stepStage, undefined);
            const none = await send({ ...as, opening: '' });
            assert.match(none.text, /Fill in both balances/u);
            const review = await send(as);
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(review.text, /An AI read these lines/u);
            assert.equal((await lines()).rows.length, came);
            assert.match(
              (await press('bringInStatement').yes(review)).text,
              /2 lines came in/u,
            );
            assert.equal((await lines()).rows.length, came + 2);
            assert.equal(asked, 1, 'the paper was read again on the way');

            // A line that nobody could read refuses the paper, by its place.
            reply = { ...june, lines: [line('2026-06-02', 'Oil', '')] };
            const blank = await send(on, paper, 'manager', 'june.pdf');
            assert.match(
              blank.text,
              /Line 1 \(Oil\): its amount could not be read/u,
            );
            // Nothing that did not pass the scan reaches the reader.
            clean = false;
            const unsafe = await send(on, paper, 'manager', 'june.pdf');
            assert.match(unsafe.text, /did not pass the safety check/u);
            assert.equal(asked, 2);
            clean = true;
          },
        );

        await t.test(
          'money between any two accounts with statements, also to one that owes',
          async () => {
            const move = press('moveMoney');
            const asked = {
              company: COMPANY,
              from: '1010',
              to: '2150',
              amount: '25',
              currency: 'CAD',
              day: today(),
            };
            const review = await move.review(asked);
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(
              review.text,
              /2150 Fuel card then owes that much less/u,
            );
            assert.match(review.text, /does not count again/u);
            assert.doesNotMatch(review.text, /no cash comes/u);
            const drawn = await move.review({
              ...asked,
              from: '2150',
              to: '1010',
            });
            assert.match(
              drawn.text,
              /2150 Fuel card then owes that much more/u,
            );
            assert.match((await move.yes(review)).text, /is booked/u);
          },
        );

        await t.test(
          'a statement is taken back on its own row, but not while a reconciliation holds its lines',
          async () => {
            const read = async () =>
              (
                await w.app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) =>
                    readSourceView(
                      w.app.runtime.queryGateway,
                      view as never,
                      STATEMENTS,
                      'All',
                      COMPANY,
                    ),
                )
              ).rows;
            const http = engineHttp(w.app.baseUrl, {
              cookie: 'northstar-demo-actor=manager',
            });
            const scope = await w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                Promise.resolve(
                  readCompiledSurfaceDataBinding(
                    view as never,
                    readCompiledSurfaceManifest(view as never).surfaces.find(
                      ({ surfaceId }) => surfaceId === STATEMENTS,
                    )!,
                  ).query.legalEntityScope!.operand.parameterId,
                ),
            );
            const path = `/?${new URLSearchParams({ surface: STATEMENTS, [scope]: COMPANY }).toString()}`;
            const all = await read();
            const of = (account: string, count: string) =>
              all.find(
                ({ text }) =>
                  text[BANK_STATEMENTS.account] === account &&
                  text[BANK_STATEMENTS.lines]?.startsWith(count),
              )!.rowId;
            const held = await http.review(
              path,
              back.actionId,
              { reason: 'wrong' },
              of('2150 Fuel card', '2'),
            );
            assert.match(
              held.html,
              /2 lines of this statement stand in a reconciliation/u,
              held.html.slice(-1500),
            );
            const was = (await lines()).rows.length;
            const review = await http.review(
              path,
              back.actionId,
              { reason: 'wrong' },
              of('1010 Bank', '2'),
            );
            assert.match(review.html, /Lines that go/u);
            const done = await http.post(
              path,
              engineForm(review.html, 'review'),
            );
            assert.match(
              done.html,
              /2 lines were taken back/u,
              done.html.slice(-1500),
            );
            assert.equal((await lines()).rows.length, was - 2);

            // What a file had withdrawn came in again by a later one: that one goes first.
            await account('1030', 'Third bank');
            const third = { ...base, account: '1030', ...columns };
            const file = (rows: string) =>
              `When,What,Out,In\r\n05/01/2026,x,1.00,\r\n${rows}05/09/2026,y,1.00,\r\n`;
            for (const [name, rows, missing] of [
              ['first.csv', '05/04/2026,Fuel,80.00,\r\n', ''],
              ['wrong.csv', '05/05/2026,Hat,3.00,\r\n', 'gone'],
              ['right.csv', '05/04/2026,Fuel,80.00,\r\n', 'stays'],
            ] as const) {
              const came = await send(
                { ...third, missing },
                file(rows),
                'manager',
                name,
              );
              assert.match(
                (await press('bringInStatement').yes(came)).text,
                /lines came in/u,
                came.text.slice(0, 900),
              );
            }
            const wrong = (await read()).find(
              ({ text }) => text[BANK_STATEMENTS.name] === 'wrong.csv',
            )!;
            const twice = await http.review(
              path,
              back.actionId,
              { reason: 'wrong' },
              wrong.rowId,
            );
            assert.match(
              twice.html,
              /right\.csv.{1,8}came later and brought lines that this one had changed or withdrawn/u,
              twice.html.slice(-1500),
            );
          },
        );

        await t.test(
          '5,000 lines come in on the page, in one press',
          async (s) => {
            const many = `When,What,Out,In\r\n${Array.from({ length: 5000 }, (_, at) => `04/${String(1 + (at % 28)).padStart(2, '0')}/2026,Shop ${String(at)},${String(1 + (at % 90))}.25,\r\n`).join('')}`;
            const from = performance.now();
            const review = await send(base, many);
            const read = performance.now();
            assert.match(
              review.text,
              /New lines 5000/u,
              review.text.slice(0, 600),
            );
            assert.match(
              (await press('bringInStatement').yes(review)).text,
              /5000 lines came in/u,
            );
            s.diagnostic(
              `read and reviewed ${String(Math.round(read - from))} ms, written ${String(Math.round(performance.now() - read))} ms`,
            );
          },
        );

        await t.test(
          'more questions than a form can show are answered by nobody',
          async () => {
            await account('1020', 'Second bank');
            const on = { ...base, account: '1020' };
            const file = (word: string, count: number) =>
              `When,What,Out,In\r\n${Array.from({ length: count }, (_, at) => `03/02/2026,${word} ${String(at)},${String(at + 1)}.00,\r\n`).join('')}`;
            const first = await send({ ...on, ...columns }, file('Shop', 201));
            await press('bringInStatement').yes(first);
            const many = await send({ ...on, again: 'same' }, file('Pay', 201));
            assert.equal(many.status, 422);
            assert.match(
              many.text,
              /201 lines of this file have to be compared with lines that are here.*at most 200/u,
            );
            assert.doesNotMatch(many.text, /They are the same lines/u);
            const all = await send({ ...on, again: 'same' }, file('Pay', 200));
            assert.match(all.text, /Nothing in this file is new/u);
          },
        );

        await t.test(
          'before a discard the later files are named that counted its typed lines',
          async () => {
            await account('1040', 'Fourth bank');
            const NS = 'northstar.app:';
            const actor = {
              headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const input = (name: string) => ({
              path: ['arguments', name],
              value: { source: 'input', inputId: name },
            });
            const read = () =>
              w.app.runtime.entry.run(actor, (view) =>
                w.app.runtime.taskInputReview.review(
                  view as never,
                  {
                    steps: [
                      {
                        operation: {
                          targetId: `${NS}operation.bookkeeping_bank_discard`,
                        },
                        bindings: [input('bankAccountId'), input('currency')],
                      },
                    ],
                  },
                  COMPANY,
                  { bankAccountId: '1040', currency: 'CAD' },
                ),
              );
            // Nothing to say: the ledger tells what it refuses.
            assert.equal(await read(), null);
            await g.done('bookkeeping_bank_statement', {
              recordId: COMPANY,
              expectedRevision: 1,
              arguments: {
                bankAccountId: '1040',
                currency: 'CAD',
                periodStart: '2026-03-01',
                periodEnd: '2026-03-31',
                openingBalance: '0',
                closingBalance: '-5.00',
                statementCsv:
                  'Date,Amount,Description\n2026-03-02,-5.00,Rope\n',
              },
            });
            assert.equal(await read(), null);
            const came = await send(
              { ...base, ...columns, account: '1040' },
              'When,What,Out,In\r\n03/02/2026,Rope,5.00,\r\n04/02/2026,Oil,6.00,\r\n',
              'manager',
              'april.csv',
            );
            assert.match(
              (await press('bringInStatement').yes(came)).text,
              /1 lines came in\. 1 were here already/u,
            );
            const GO =
              /go with it: 1\. .*because they were here: april\.csv\. Bring them in again/u;
            const said = await read();
            assert.match(said?.kind === 'reviewed' ? said.notice! : '', GO);
            const button = await press('discardReconciliation').review({
              company: COMPANY,
              bankAccountId: '1040',
              currency: 'CAD',
              reason: 'The wrong file',
            });
            assert.equal(button.status, 200, button.text.slice(0, 900));
            assert.match(button.text, GO);
          },
        );

        await t.test(
          'another company, and who has no right to it',
          async () => {
            const other = await f.company('SHED', 'Tool Shed');
            await g.holds('buyer', other);
            assert.notEqual((await send(base, may, 'buyer')).status, 200);
            await g.holds('buyer', COMPANY, [
              'northstar.ledger:permission.bank_reconcile',
            ]);
            await assert.rejects(lines('buyer'));
          },
        );
      },
      {
        formFill: {
          scanner: {
            scan: ({ digest }) => Promise.resolve({ clean, digest } as never),
          },
          model: {
            read: ({ parts }) => {
              asked += 1;
              assert.ok(parts.some(({ kind }) => kind === 'document'));
              return Promise.resolve({
                text: JSON.stringify(reply),
                stop: 'end',
              });
            },
          },
        },
      },
    );
  },
);

test('a company that adds none of it is offered it, and sees nothing', () => {
  const offered = allPopupOptions(booksAuthored([logType]) as never).filter(
    ({ engine, surface }) =>
      engine &&
      surface.endsWith(`${LOG}_detail`) &&
      BUTTONS.some(([kind]) => kind === engine.kind),
  );
  assert.equal(offered.length, BUTTONS.length);
  assert.doesNotMatch(
    JSON.stringify(booksAuthored([logType])),
    /bringInStatement|northstar\.bank:source\.(?:lines|statements)/u,
  );
});

test('where nothing reads a paper, a PDF is refused in words and not held', async () => {
  const { button, actionId } = bookButton(
    [logType],
    LOG,
    'bringInStatement',
    'New statement',
    'Yes',
  );
  await withMonthlyBooks(
    'bank-lines-no-paper',
    [logType, button],
    async (w) => {
      const g = booksGaps(w);
      const { path } = g.at(LOG, await g.log('High tide'), actionId, {});
      const form = new FormData();
      for (const [name, value] of Object.entries({
        stepButton: actionId,
        stepStage: 'review',
        'ask:company': COMPANY,
        'ask:account': '1010',
        'ask:currency': 'CAD',
      }))
        form.set(name, value);
      form.set(
        'file:file',
        new Blob([Uint8Array.from(textPdf(['June']))]),
        'june.csv',
      );
      const answer = await fetch(new URL(path, w.app.baseUrl), {
        method: 'POST',
        headers: {
          cookie: 'northstar-demo-actor=manager',
          origin: new URL(w.app.baseUrl).origin,
        },
        body: form,
      });
      const html = await answer.text();
      assert.match(html, /A PDF or a picture cannot be read here/u);
      assert.doesNotMatch(html, /read by the AI/u);
      assert.equal(engineForm(html, 'ask')['ask:file'] ?? '', '');
    },
  );
});
