// postgres-suite: postgres-866 (estimate 120 s)
/**
 * BANK-RULES-1 on real pages: a company says what is made of a line of its bank and
 * of a record of a harbour log, which no code names. A person books the rent, the fuel
 * split 80 to 20 and a payment of a loan; a line that almost fits says why; each is
 * undone in one press, and nothing else takes half of it away.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { ROW_MAKES } from '../../packages/canonical-model/src/row-make-source.js';
import { BANK_LINES } from '../../packages/canonical-model/src/standing-open-sources.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  firstOf,
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import {
  BY_HAND,
  CHECK,
  CHECKS,
  engineButton,
  FUEL,
  LINES,
  LOAN,
  LOG,
  MADE,
  RENT,
  rowRuleChain,
} from '../helpers/row-rule-designs.js';
import { readSourceView } from '../helpers/source-lists.js';

/** The second of a month, so many months from this one. */
const second = (months: number) => firstOf(months).replace(/01$/u, '02');
const LOG_PAGE = `${NS}:surface.${LOG}_detail`;

test(
  'a row is booked by a rule of the company, or by hand',
  { timeout: 900_000 },
  async (t) => {
    const chain = rowRuleChain([RENT, FUEL, LOAN, BY_HAND, CHECKS]);
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    const check = engineButton(chain, LOG_PAGE, 'makeFromRow');
    await withMonthlyBooks(
      'row-make',
      [...chain, ...([book, undo, check] as unknown as Json[])],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const other = await f.company('ROWS2', 'Second company');
        const line = async (
          day: string,
          amount: number,
          words: string,
          company: string = COMPANY,
        ) => {
          const [coming] = await w.asOwner<{ id: string }>(
            `INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
               first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
             SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'CAD','file',$3,repeat(replace(gen_random_uuid()::text,'-',''),2),$4,$4,false,
                 1,0,gen_random_uuid(),gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$5 RETURNING import_id AS id`,
            [
              company,
              w.accounts.get(`${company} 1010`),
              `${randomUUID()}.csv`,
              day,
              w.releaseId,
            ],
          );
          const [made] = await w.asOwner<{ id: string }>(
            `INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
             SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'CAD',i.import_id,1,$2,$3,$4
               FROM platform.bank_imports i WHERE i.import_id=$1 RETURNING line_id AS id`,
            [coming!.id, day, amount, words],
          );
          return made!.id;
        };
        const pathOf = async (surface: string, more = {}, company = COMPANY) =>
          `/?${new URLSearchParams({
            surface,
            [await w.app.runtime.entry.run(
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
            )]: company,
            ...more,
          }).toString()}`;
        const lines = await pathOf(LINES);
        const made = await pathOf(MADE);
        const http = (actor = 'manager') =>
          engineHttp(w.app.baseUrl, {
            cookie: `northstar-demo-actor=${actor}`,
          });
        const text = (html: string) =>
          (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
            .replaceAll(/<[^>]*>/gu, ' ')
            .replaceAll('&quot;', '"')
            .replaceAll(/\s+/gu, ' ');
        const ruleId = (name: string) => `${NS}:rowrule.custom_${name}`;
        const review = async (
          row: string,
          typed: Readonly<Record<string, string>>,
          at = lines,
          actor = 'manager',
        ) => {
          const answer = await http(actor).review(
            at,
            book.actionId,
            typed,
            row,
          );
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
        const bookAs = async (
          row: string,
          rule: string,
          day: string,
          more = {},
        ) => {
          const seen = await review(row, { rule: ruleId(rule), day, ...more });
          assert.equal(seen.status, 200, seen.text.slice(-1500));
          assert.match(seen.html, /data-step-review/u, seen.text.slice(-1500));
          return { seen, said: await yes(lines, seen.html) };
        };
        const read = (surface: string, company: string = COMPANY) =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              readSourceView(
                w.app.runtime.queryGateway,
                view as never,
                surface,
                'All',
                company,
              ),
          );
        const matched = async (row: string) =>
          (await read(LINES)).rows.find(({ rowId }) => rowId === row)!.text[
            BANK_LINES.matched
          ];
        /** Every entry since the last look, with its accounts and cents. */
        let seenEntries = 0;
        const entries = async () => {
          const all = await w.asOwner<{ said: string }>(
            `SELECT x.accounting_date || ' ' || x.entry_kind || ' ' || string_agg(a.account_code || l.side || l.amount, ' ' ORDER BY l.line_number) AS said
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
               JOIN platform.ledger_accounts a USING (tenant_id, environment_id, account_id)
              GROUP BY x.entry_id, x.accounting_date, x.entry_kind, x.recorded_at ORDER BY x.recorded_at, x.entry_id`,
          );
          const fresh = all.slice(seenEntries).map(({ said }) => said);
          seenEntries = all.length;
          return fresh;
        };
        const undoOf = async (row: { readonly rowId: string }) => {
          const asked = await http().review(made, undo.actionId, {}, row.rowId);
          return { ...asked, text: text(asked.html) };
        };
        const newest = async () =>
          (await read(MADE)).rows.filter(
            ({ text: one }) => one[ROW_MAKES.stands] === 'Stands',
          );
        const [march, april, may] = [second(-3), second(-2), second(-1)];

        let rent = '';
        await t.test('rent is booked and matched, once', async () => {
          rent = await line(march, -85_000, 'RENT UNIT 4');
          const open = await http().open(lines, book.actionId, rent);
          assert.match(text(open.html), /Your rule “Rent” fits/u);
          const { seen, said } = await bookAs(rent, 'rent', march);
          assert.match(seen.text, /850\.00/u);
          assert.match(said, /It is made and booked/u, said.slice(-1500));
          assert.deepEqual(await entries(), [
            `${march} manual 1010C85000 6000D85000`,
          ]);
          assert.equal(await matched(rent), 'Yes');
          const again = await review(rent, {
            rule: ruleId('rent'),
            day: march,
          });
          assert.match(again.text, /matched already/u);
        });

        await t.test('fuel is split 80 to 20, to the cent', async () => {
          const fuel = await line(april, -10_001, 'fuel station 12');
          const { said } = await bookAs(fuel, 'fuel', april);
          assert.match(said, /It is made and booked/u, said.slice(-1500));
          assert.deepEqual(await entries(), [
            `${april} manual 1010C10001 6000D8001 6100D2000`,
          ]);
        });

        await t.test(
          'a payment of a loan is interest on what is owed, and the rest',
          async () => {
            await f.write(COMPANY, firstOf(-4), [
              ['1010', 'D', 2_400_000],
              ['2500', 'C', 2_400_000],
            ]);
            await entries();
            for (const [day, interest, principal] of [
              [april, 12_000, 88_000],
              [may, 11_560, 88_440],
            ] as const) {
              const loan = await line(day, -100_000, 'LOAN PAYMENT');
              const { said } = await bookAs(loan, 'loan', day);
              assert.match(said, /It is made and booked/u, said.slice(-1500));
              assert.deepEqual(await entries(), [
                `${day} manual 1010C100000 6100D${String(interest)} 2500D${String(principal)}`,
              ]);
            }
          },
        );

        await t.test(
          'a line of 851.00 names its best guess and the reason; money that comes back fits nothing',
          async () => {
            const odd = await line(may, -85_100, 'RENT UNIT 4');
            const open = text(
              (await http().open(lines, book.actionId, odd)).html,
            );
            assert.match(
              open,
              /“Rent” almost fits: the rule says 850\.00, this is 851\.00/u,
              open.slice(-1500),
            );
            const back = await line(may, 6_000, 'FUEL REFUND');
            assert.match(
              text((await http().open(lines, book.actionId, back)).html),
              /“Fuel” almost fits: the rule is for money out, and this came in/u,
            );
            const dear = await line(may, -900_000, 'FUEL');
            assert.match(
              text((await http().open(lines, book.actionId, dear)).html),
              /the rule says at most 200\.00, this is 9,000\.00/u,
            );
          },
        );

        await t.test('by hand a person says the parts', async () => {
          const cash = await line(may, -5_000, 'SHOP 77');
          const typed = {
            'parts.0.to': '6000',
            'parts.0.how': 'amount',
            'parts.0.much': '12.50',
            'parts.1.to': '6100',
            'parts.1.how': 'rest',
          };
          const none = await review(cash, {
            rule: ruleId('something_else'),
            day: may,
            'parts.0.to': '6000',
            'parts.0.how': 'share',
            'parts.0.much': '80',
          });
          assert.match(none.text, /What is left/u, none.text.slice(-1500));
          const { said } = await bookAs(cash, 'something_else', may, typed);
          assert.match(said, /It is made and booked/u, said.slice(-1500));
          assert.deepEqual(await entries(), [
            `${may} manual 1010C5000 6000D1250 6100D3750`,
          ]);
        });

        await t.test('two people at one line book it once', async () => {
          const both = await line(may, -85_000, 'RENT');
          const [mine, theirs] = await Promise.all([
            review(both, { rule: ruleId('rent'), day: may }),
            review(both, { rule: ruleId('rent'), day: may }),
          ]);
          const said = await Promise.all([
            yes(lines, mine!.html),
            yes(lines, theirs!.html),
          ]);
          assert.equal(
            said.filter((one) => /It is made and booked/u.test(one)).length,
            1,
            said.join('\n').slice(-3000),
          );
          assert.equal((await entries()).length, 1);
        });

        await t.test(
          'one press undoes entry and match; neither goes alone',
          async () => {
            const [row] = (await newest()).filter(
              ({ text: one }) => one[ROW_MAKES.rule] === 'Fuel',
            );
            assert.ok(row);
            // The match alone.
            const [set] = await w.asOwner<{ id: string; line: string }>(
              `SELECT m.match_set AS id, m.line_id::text AS line FROM platform.row_makes k JOIN platform.bank_reconciliation_matches m
                 ON m.line_id::text = k.row_key AND m.live WHERE k.make_id = $1`,
              [row.rowId],
            );
            await assert.rejects(
              w.asOwner(
                `SELECT north_star_internal.bank_match_undo($1, s, gen_random_uuid()) FROM platform.bank_match_sets s WHERE s.match_set = $2`,
                [w.releaseId, set!.id],
              ),
              /bank\.lineBooked/u,
            );
            const asked = await undoOf(row);
            assert.match(
              asked.html,
              /data-step-review/u,
              asked.text.slice(-1500),
            );
            const said = await yes(made, asked.html);
            assert.match(said, /The booking is undone/u, said.slice(-1500));
            const [back] = await entries();
            assert.match(
              back ?? '',
              / reversal 1010D10001 6000C8001 6100C2000$/u,
            );
            assert.equal(await matched(set!.line), 'No');
            assert.match((await undoOf(row)).text, /undone already/u);
          },
        );

        await t.test(
          'a closed month, an account that is out of use and another company are refused',
          async () => {
            const late = await line(march, -4_000, 'FUEL');
            await w.closeThrough(march);
            const closed = await review(late, {
              rule: ruleId('fuel'),
              day: march,
            });
            assert.match(
              closed.text,
              /The books are closed through/u,
              closed.text.slice(-1500),
            );
            await w.closeThrough(null);
            const use = (inUse: boolean) =>
              w.asOwner(
                'UPDATE platform.ledger_accounts SET active = $2 WHERE account_id = $1',
                [w.accounts.get(`${COMPANY} 6100`), inUse],
              );
            await use(false);
            const gone = await review(late, {
              rule: ruleId('fuel'),
              day: march,
            });
            assert.match(
              gone.text,
              /One of the accounts is not in use/u,
              gone.text.slice(-1500),
            );
            await use(true);
            const theirs = await line(may, -85_000, 'RENT', other);
            const crossed = await review(theirs, {
              rule: ruleId('rent'),
              day: may,
            });
            assert.doesNotMatch(crossed.html, /data-step-review/u);
            assert.deepEqual(await entries(), []);
            assert.equal((await read(MADE, other)).rows.length, 0);
          },
        );

        await t.test('who may not post journals books nothing', async () => {
          await g.holds('buyer', COMPANY, [
            'northstar.ledger:permission.journal_post',
          ]);
          const mine = await line(may, -4_000, 'FUEL');
          const asked = await review(
            mine,
            { rule: ruleId('fuel'), day: may },
            lines,
            'buyer',
          );
          assert.doesNotMatch(asked.html, /data-step-review/u);
        });

        await t.test(
          'a record of the company makes another one, and is undone',
          async () => {
            const log = randomUUID();
            const done = await w.world.invoke(`${LOG}_create`, {
              recordId: log,
              legalEntityId: COMPANY,
              relations: {},
              values: { [`${NS}:field.${LOG}_place`]: 'North pier 7' },
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const page = await pathOf(LOG_PAGE, { record: log });
            const seen = await http().post(page, {
              stepButton: check.actionId,
              stepStage: 'review',
              'ask:rule': ruleId('loose_moorings'),
            });
            assert.match(
              seen.html,
              /data-step-review/u,
              text(seen.html).slice(-1500),
            );
            assert.match(text(seen.html), /North pier 7/u);
            const said = await yes(page, seen.html);
            assert.match(said, /It is made\./u, said.slice(-1500));
            const [row] = (await newest()).filter(
              ({ text: one }) => one[ROW_MAKES.rule] === 'Loose moorings',
            );
            assert.equal(row!.entityId, `${NS}:entity.${CHECK}`);
            const asked = await undoOf(row!);
            assert.match(await yes(made, asked.html), /The booking is undone/u);
            assert.deepEqual(await entries(), []);
          },
        );
      },
    );
  },
);
