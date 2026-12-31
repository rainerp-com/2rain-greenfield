// postgres-suite: postgres-897 (estimate 120 s)
/**
 * BANK-RULES-1, slice 3, on real pages: "Book what the rules know". It books only what is
 * exact, says before the yes what it books and what it leaves and why, books each row by
 * itself, and none twice. Lines of a bank, bills of a supplier, and a harbour log that no
 * code names. Everything is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { engineForm } from '../helpers/engine-press.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import { supplierTypes } from '../helpers/monthly-books-designs.js';
import {
  firstOf,
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { rowMakePages, second } from '../helpers/row-make-pages.js';
import {
  ASK_PAPER,
  BY_HAND,
  CHECKS,
  engineButton,
  FITS,
  fitsList,
  FUEL,
  LINES,
  LOAN,
  LOG,
  MADE,
  RENT,
  rowRuleChain,
} from '../helpers/row-rule-designs.js';

const LOGS = `${NS}:surface.${LOG}_list`;
/** It fits what the rule for fuel fits too. */
const DOCK: Json = {
  ...FUEL,
  label: 'Dock',
  words: 'DOCK SEVEN',
  parts: '6100',
};

test(
  'the rules of a company are applied to all rows at once, and only what is exact is booked',
  { timeout: 900_000 },
  async (t) => {
    const base = rowRuleChain(
      [
        RENT,
        FUEL,
        DOCK,
        LOAN,
        BY_HAND,
        CHECKS,
        { ...ASK_PAPER, label: 'Paper is missing' },
      ],
      [supplierTypes()],
    );
    const chain = [...base, fitsList(base)];
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    const all = engineButton(chain, FITS, 'bookByRules');
    const ofLines = engineButton(chain, LINES, 'bookByRules');
    const ofLogs = engineButton(chain, LOGS, 'bookByRules');
    await withMonthlyBooks(
      'row-make-all',
      [...chain, ...([book, undo, all, ofLines, ofLogs] as unknown as Json[])],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const other = await f.company('ROWS2', 'Second company');
        const p = await rowMakePages(w, { book, undo });
        const { line, http, text, yes, entries, matched } = p;
        const [march, april, may] = [second(-3), second(-2), second(-1)];
        const fits = await p.pathOf(FITS);
        const look = async (
          at = fits,
          button = all.actionId,
          actor = 'manager',
        ) => {
          const { html } = await http(actor).post(at, {
            stepButton: button,
            stepStage: 'review',
          });
          const table = (title: RegExp) =>
            text(
              new RegExp(`<[^>]*>${title.source}[\\s\\S]*?</table>`, 'u').exec(
                html,
              )?.[0] ?? '',
            );
          return {
            html,
            text: text(html),
            books: table(/It books /u),
            leaves: table(/It leaves /u),
          };
        };
        const newLog = async (place: string) => {
          const done = await w.world.invoke(`${LOG}_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            relations: {},
            values: { [`${NS}:field.${LOG}_place`]: place },
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        /** Nothing is left to pay of it. */
        const voided = (recordId: string) => {
          const bills = w.table(`${NS}:entity.custom_office_bill`);
          return w.asOwner(
            `UPDATE ${bills.name} SET ${bills.column(`${NS}:field.custom_office_bill_balance`)}=0 WHERE record_id=$1`,
            [recordId],
          );
        };
        const makes = async () =>
          Number(
            (
              await w.asOwner<{ n: string }>(
                'SELECT count(*)::text AS n FROM platform.row_makes WHERE live',
              )
            )[0]!.n,
          );
        /** A line goes again, so that the next part starts from nothing. */
        const takeOff = (words: string) =>
          w.asOwner(
            `UPDATE platform.bank_lines SET live=false, gone_reason='takenBack', gone_principal_id=gen_random_uuid(),
                 gone_invocation_id=gen_random_uuid(), gone_at=now()
               WHERE live AND words LIKE $1 AND company_id=$2 AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE m.line_id=bank_lines.line_id AND m.live)
                 AND NOT EXISTS (SELECT FROM platform.row_makes k WHERE k.row_key=bank_lines.line_id::text AND k.live)`,
            [words, COMPANY],
          );

        await t.test(
          'what it books and what it leaves are read first; then the rent, the fuel 80 to 20, the loan and the log are booked',
          async () => {
            // A loan of 24,000.00, so that a month of 6 % is 120.00.
            await f.write(COMPANY, firstOf(-5), [
              ['1000', 'D', 2_400_000],
              ['2500', 'C', 2_400_000],
            ]);
            await entries();
            const rent = await line(april, -85_000, 'RENT UNIT 4');
            const next = await line(may, -85_000, 'RENT UNIT 4');
            const odd = await line(may, -85_100, 'RENT UNIT 4');
            const fuel = await line(may, -10_001, 'FUEL STOP 12');
            const two = await line(may, -5_000, 'FUEL DOCK SEVEN');
            const loan = await line(april, -100_000, 'LOAN PAYMENT');
            const later = await line(may, -100_000, 'LOAN PAYMENT');
            await line(may, 4_242, 'SOMETHING STRANGE');
            await line(may, -85_000, 'RENT UNIT 4', other);
            await newLog('North pier 7');
            const seen = await look();
            assert.match(seen.books, /these 5 rows/u, seen.text.slice(0, 3000));
            assert.match(
              seen.books,
              /FUEL STOP 12 -100\.01 CAD Fuel 80\.01 to 6000, 20\.00 to 6100/u,
            );
            assert.match(
              seen.books,
              /LOAN PAYMENT -1,000\.00 CAD Loan 120\.00 to 6100, 880\.00 to 2500/u,
            );
            assert.match(
              seen.books,
              /North pier 7 Loose moorings Berth check/u,
            );
            assert.equal(seen.books.match(/RENT UNIT 4/gu)?.length, 2);
            assert.match(
              seen.leaves,
              /-851\.00 CAD “Rent” almost fits: the rule says 850\.00, this is 851\.00/u,
              seen.leaves,
            );
            assert.match(
              seen.leaves,
              /FUEL DOCK SEVEN -50\.00 CAD 2 of your rules fit: “Dock”, “Fuel”/u,
            );
            assert.match(
              seen.leaves,
              /-1,000\.00 CAD A part is worked out from a balance, and an earlier line/u,
            );
            assert.match(seen.text, /1 row fits no rule/u);
            // Looking booked nothing.
            assert.deepEqual(await entries(), []);
            assert.equal(await makes(), 0);

            const said = await yes(fits, seen.html);
            assert.match(said, /5 rows are booked/u, said.slice(-1500));
            assert.deepEqual(
              (await entries()).sort(),
              [
                `${april} manual 1010C100000 6100D12000 2500D88000`,
                `${april} manual 1010C85000 6000D85000`,
                `${may} manual 1010C10001 6000D8001 6100D2000`,
                `${may} manual 1010C85000 6000D85000`,
              ].sort(),
            );
            for (const row of [rent, next, fuel, loan])
              assert.equal(await matched(row), 'Yes');
            for (const row of [odd, two, later])
              assert.equal(await matched(row), 'No');
            assert.equal(await makes(), 5);
            // The very same form once more, and the same yes from another page.
            assert.match(
              await yes(fits, seen.html),
              /done already by this very form[\s\S]*5 rows are booked/u,
            );
            assert.match(
              await yes(fits, seen.html, randomUUID()),
              /changed since/u,
            );
            assert.deepEqual(await entries(), []);

            // The month after: the balance is lower now, and only then it is June's turn.
            const again = await look();
            // The log is done, so nobody is told of it again.
            assert.doesNotMatch(again.text, /North pier 7/u);
            assert.match(
              again.books,
              /LOAN PAYMENT -1,000\.00 CAD Loan 115\.60 to 6100, 884\.40 to 2500/u,
              again.text.slice(0, 2500),
            );
            assert.match(await yes(fits, again.html), /One row is booked/u);
            assert.deepEqual(await entries(), [
              `${may} manual 1010C100000 6100D11560 2500D88440`,
            ]);
            await takeOff('%');
          },
        );

        await t.test(
          'whatever is open and could be the row instead makes it ask, however old it is',
          async () => {
            const leaves = async (why: RegExp, one = /RENT/u) => {
              const {
                leaves: left,
                books,
                text: whole,
              } = await look(await p.pathOf(LINES), ofLines.actionId);
              assert.equal(books, '', whole.slice(0, 1500));
              assert.match(left, one);
              assert.match(left, why, left);
            };
            const landlord = await w.supplier('Harbour Rooms');
            await line(march, -85_000, 'RENT UNIT 9');
            // A bill of the same amount, far outside any days.
            const bill = await w.bill(landlord, 'Rent', '850', second(-6));
            await leaves(
              /Office bill OB-\S+ of Harbour Rooms, 850\.00 from [\d-]+, is open\. It may be this/u,
            );
            await voided(bill);
            // Two bills of one supplier that come to it together.
            const parts = [
              await w.bill(landlord, 'Rent', '500', second(-6)),
              await w.bill(landlord, 'Rent', '350', second(-5)),
            ];
            await leaves(
              /1 more of the same are open and come to this amount/u,
            );
            for (const one of parts) await voided(one);
            await takeOff('RENT%');
            // Money that comes in on another own account.
            await line(march, -85_000, 'RENT UNIT 9');
            await line(march, 85_000, 'IN', COMPANY, '1000');
            await leaves(
              /The same amount goes the other way on “[^”]+” on [\d-]+: it may be money between your own accounts/u,
            );
            await takeOff('IN');
            await takeOff('RENT%');
            // What its text names is open, whatever its amount.
            await w.bill(landlord, 'Rent', '1200', second(-2));
            await line(march, -85_000, 'RENT HARBOUR ROOMS');
            await leaves(/Its text names Harbour Rooms/u);
            await takeOff('RENT%');
            // A paper was asked for it: a person looks.
            const asked = await line(march, -85_000, 'RENT UNIT 9');
            await p.bookAs(asked, 'paper_is_missing', march);
            await leaves(/Something was made of it already/u);
            await takeOff('RENT%');
            await line(second(-4), -85_000, 'RENT UNIT 9');
            // An entry nobody matched yet.
            await f.write(COMPANY, second(-5), [
              ['6000', 'D', 85_000],
              ['1010', 'C', 85_000],
            ]);
            await leaves(/Entry \d+, 850\.00 from [\d-]+, is open/u);
            await takeOff('RENT%');
          },
        );

        await t.test(
          'a row that is refused in the middle stops no other, and is named with the reason',
          async () => {
            await takeOff('%');
            await entries();
            const [one, bad, three] = [
              await line(may, -1_100, 'FUEL A'),
              await line(may, -1_200, 'FUEL B'),
              await line(may, -1_300, 'FUEL C'),
            ];
            const seen = await look();
            assert.match(seen.books, /these 3 rows/u, seen.text.slice(0, 2500));
            await w.asOwner(`CREATE FUNCTION platform.test_not_this() RETURNS trigger LANGUAGE plpgsql AS
              $f$ BEGIN IF NEW.line_id = '${bad}' THEN RAISE EXCEPTION 'bank.entryAfterPeriod'; END IF; RETURN NEW; END $f$`);
            await w.asOwner(`CREATE TRIGGER test_not_this BEFORE INSERT ON platform.bank_reconciliation_matches
              FOR EACH ROW EXECUTE FUNCTION platform.test_not_this()`);
            const said = await yes(fits, seen.html);
            await w.asOwner(
              'DROP TRIGGER test_not_this ON platform.bank_reconciliation_matches',
            );
            assert.match(
              said,
              /2 rows are booked\. 1 was not booked: [\d-]+ FUEL B, -12\.00 CAD: The entry would be later than your company allows/u,
              said.slice(-1500),
            );
            assert.deepEqual(
              [await matched(one), await matched(bad), await matched(three)],
              ['Yes', 'No', 'Yes'],
            );
            // Nothing of the refused one stayed.
            assert.equal((await entries()).length, 2);
            assert.equal((await w.drafts('FUEL B')).length, 0);
            const rest = await look();
            assert.match(rest.books, /this row[\s\S]*FUEL B/u);
            // Two people at the same moment: it is booked once.
            const both = await Promise.all([
              yes(fits, rest.html, randomUUID()),
              yes(fits, rest.html, randomUUID()),
            ]);
            assert.equal((await entries()).length, 1, both.join('\n'));
          },
        );

        await t.test(
          'a fault in the middle ends it: what was booked stays, and the page says where it ended',
          async () => {
            await takeOff('%');
            await entries();
            const [one, bad, three] = [
              await line(may, -1_110, 'FUEL A'),
              await line(may, -1_220, 'FUEL B'),
              await line(may, -1_330, 'FUEL C'),
            ];
            const seen = await look();
            assert.match(seen.books, /these 3 rows/u, seen.text.slice(0, 2500));
            // The second that is booked, whichever it is.
            await w.asOwner(`CREATE OR REPLACE FUNCTION platform.test_not_this() RETURNS trigger LANGUAGE plpgsql AS
              $f$ BEGIN IF (SELECT count(*) FROM platform.bank_reconciliation_matches m WHERE m.live AND m.line_id IN ('${one}','${bad}','${three}')) = 1
                THEN RAISE EXCEPTION 'something broke'; END IF; RETURN NEW; END $f$`);
            await w.asOwner(`CREATE TRIGGER test_not_this BEFORE INSERT ON platform.bank_reconciliation_matches
              FOR EACH ROW EXECUTE FUNCTION platform.test_not_this()`);
            const said = await yes(fits, seen.html);
            await w.asOwner(
              'DROP TRIGGER test_not_this ON platform.bank_reconciliation_matches',
            );
            assert.match(
              said,
              /One row is booked[\s\S]*It ended at “[\d-]+ FUEL [ABC], -1[123]\.[123]0 CAD”\. What was booked before that stays/u,
              said.slice(-1500),
            );
            assert.equal((await entries()).length, 1);
            assert.match(
              await yes(fits, (await look()).html),
              /2 rows are booked/u,
            );
            assert.equal((await entries()).length, 2);
          },
        );

        await t.test(
          'a closed month, an account that is not in use, and papers that are not shown are said before the yes',
          async () => {
            await takeOff('%');
            await line(march, -1_400, 'FUEL D');
            await w.closeThrough(march);
            assert.match(
              (await look()).text,
              new RegExp(`The books are closed through ${march}`, 'u'),
            );
            await w.closeThrough(null);
            const use = (active: boolean) =>
              w.asOwner(
                "UPDATE platform.ledger_accounts SET active=$2 WHERE company_id=$1 AND account_code='6100'",
                [COMPANY, active],
              );
            await use(false);
            assert.match(
              (await look()).text,
              /FUEL D -14\.00 CAD Account 6100 is not in use in this company/u,
            );
            await use(true);
            await g.holds('buyer', null, [
              `${NS}:permission.custom_office_bill_read`,
            ]);
            const theirs = await look(fits, all.actionId, 'buyer');
            assert.doesNotMatch(theirs.html, /data-step-review/u);
            assert.match(
              theirs.text,
              /You may not see every open paper of this company/u,
              theirs.text.slice(0, 1500),
            );
            // Who may not match with the bank is told nothing of its lines.
            await g.holds('buyer', null, [
              'northstar.ledger:permission.bank_reconcile',
            ]);
            const none = await look(fits, all.actionId, 'buyer');
            assert.doesNotMatch(none.text, /FUEL D/u, none.text.slice(0, 1500));
          },
        );

        await t.test(
          'pressed on the list of a record type it takes that list alone, and another company nothing of this one',
          async () => {
            await newLog('South pier 2');
            const logs = await p.pathOf(LOGS);
            const seen = await look(logs, ofLogs.actionId);
            assert.match(seen.books, /South pier 2/u, seen.text.slice(0, 1500));
            assert.doesNotMatch(seen.text, /FUEL/u);
            assert.match(await yes(logs, seen.html), /One row is booked/u);
            const there = await look(await p.pathOf(FITS, {}, other));
            assert.match(there.books, /this row[\s\S]*RENT UNIT 4/u);
            assert.doesNotMatch(there.text, /FUEL/u);
            const { html } = await http().post(
              fits,
              engineForm(there.html, 'review'),
            );
            assert.doesNotMatch(text(html), /is booked/u);
          },
        );
      },
    );
  },
);
