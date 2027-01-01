// postgres-suite: postgres-258 (estimate 84 s)
/**
 * BANK-RULES-1, slice 3: a rule that goes with nobody asked. Nothing in the program
 * starts it, so this test makes the run of the AI and calls the act. It goes only where
 * the rule says so, what it would have done was shown for that very company, the company
 * said nothing else of the account, and its limits on the AI let it, with all the run did
 * counted in; the database asks the first two again. Everything is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { ROW_MAKES } from '../../packages/canonical-model/src/row-make-source.js';
import { rowRulesIn } from '../../packages/canonical-model/src/row-rule.js';
import { COMPANY } from '../agent/agent-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  NS,
  supplierTypes,
} from '../helpers/monthly-books-designs.js';
import {
  firstOf,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { rowMakePages, second } from '../helpers/row-make-pages.js';
import {
  BY_HAND,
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

const alone = (rule: Json, name: string): Json => ({
  ...rule,
  rule: `${NS}:rowrule.custom_${name}`,
  alone: 'yes',
});
/** It fits as surely, but the company did not let it go by itself. */
const OFFICE: Json = { ...RENT, label: 'Office', words: 'OFFICE' };

test(
  'a rule goes with nobody asked only as far as everybody said so',
  { timeout: 900_000 },
  async (t) => {
    const chain = [
      ...rowRuleChain(
        [
          RENT,
          alone(RENT, 'rent'),
          FUEL,
          alone(FUEL, 'fuel'),
          LOAN,
          alone(LOAN, 'loan'),
          CHECKS,
          alone(CHECKS, 'loose_moorings'),
          OFFICE,
          BY_HAND,
        ],
        [supplierTypes()],
      ),
      // Of the bank nothing is said; of the till up to 500.00; of the third account that
      // a person is always asked.
      {
        kind: 'declareMatching',
        account: '1000',
        days: '5',
        byItself: 'exact',
        upTo: '500',
      },
      { kind: 'declareMatching', account: '1020', days: '5' },
    ];
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    await withMonthlyBooks(
      'row-make-itself',
      [...chain, ...([book, undo] as unknown as Json[])],
      async (w) => {
        const f = await ledgerFileWorld(w);
        const other = await f.company('ROWS2', 'Second company');
        const third = randomUUID();
        w.accounts.set(`${COMPANY} 1020`, third);
        await w.asOwner(
          "SELECT north_star_internal.ledger_put_account($1,$2,'1020','northstar.ledger:role.cash','Reserve',true)",
          [COMPANY, third],
        );
        const p = await rowMakePages(w, { book, undo });
        const { line, entries, matched } = p;
        // All before the last 31 days, on any day: the 2nd of the last month is not,
        // on the 1st of January.
        const [march, april, may] = [second(-4), second(-3), second(-2)];
        const as = <T>(work: (view: never) => Promise<T>) =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) => work(view as never),
          );
        const newRun = (status = 'open', owner?: string) =>
          as(async (view: { principalId: string }) => {
            const [run] = await w.asOwner<{ id: string }>(
              `INSERT INTO platform.agent_runs(tenant_id,environment_id,run_id,company_id,owner_principal_id,seq,last_at,status,standing)
                 VALUES ($1,$2,gen_random_uuid(),$3,$4,0,0,$5,'{}') RETURNING run_id AS id`,
              [
                w.tenantId,
                w.environmentId,
                COMPANY,
                owner ?? view.principalId,
                status,
              ],
            );
            return run!.id;
          });
        const begun: { amount: string | null; row: string }[] = [];
        /** The act, in a run; `meanwhile`: between a deed that is written down and it. */
        const itself = async (
          runId?: string,
          company: string = COMPANY,
          done: readonly unknown[] = [],
          meanwhile?: () => Promise<unknown>,
        ) => {
          const id = runId ?? (await newRun());
          return as((view) =>
            w.app.runtime.bookRowsItself(view, company, randomUUID(), {
              runId: id,
              done: done as never,
              begins: async ({ amount }, row) => {
                begun.push({ amount, row });
                await meanwhile?.();
              },
            }),
          );
        };
        const why = (said: Awaited<ReturnType<typeof itself>>, words: RegExp) =>
          said.left.find(({ what }) => words.test(what))?.why ?? '';
        const rules = rowRulesIn(booksAuthored(chain));
        /** What whoever agrees to the rules is shown, for one company. */
        const look = (company: string) =>
          as(async (view) => {
            const { tries, looked } = w.app.runtime.ruleTrial;
            const tried = await tries(view, company, {
              changed: rules.filter((one) => one.alone),
              all: rules,
              sources:
                (view as { engines?: { sources: never[] } }).engines?.sources ??
                [],
              labels: {},
            });
            await looked(
              view,
              tried.flatMap(({ whole }) =>
                whole ? [{ company, rule: whole }] : [],
              ),
            );
            return tried;
          });

        const gone = (lineId: string) =>
          w.asOwner(
            `UPDATE platform.bank_lines SET live=false, gone_reason='takenBack', gone_principal_id=gen_random_uuid(),
                 gone_invocation_id=gen_random_uuid(), gone_at=now() WHERE line_id=$1`,
            [lineId],
          );
        /** Lines that nobody booked go again, so that no part leans on another. */
        const fresh = async () => {
          await w.asOwner(
            `UPDATE platform.bank_lines SET live=false, gone_reason='takenBack', gone_principal_id=gen_random_uuid(),
                 gone_invocation_id=gen_random_uuid(), gone_at=now()
               WHERE live AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE m.line_id=bank_lines.line_id AND m.live)`,
          );
          await look(COMPANY);
          await entries();
        };

        await t.test(
          'not before it was looked at for this company; then what is exact, told as its own',
          async () => {
            // A loan of 24,000.00: a month of 6 % of it is 120.00.
            await f.write(COMPANY, firstOf(-5), [
              ['1050', 'D', 2_400_000],
              ['2500', 'C', 2_400_000],
            ]);
            await entries();
            const loan = await line(april, -100_000, 'LOAN PAYMENT');
            const next = await line(may, -100_000, 'LOAN PAYMENT');
            const rent = await line(april, -85_000, 'RENT UNIT 4');
            const fuel = await line(may, -10_001, 'FUEL STOP 12');
            const office = await line(april, -85_000, 'OFFICE');
            const odd = await line(may, -85_100, 'RENT UNIT 4');
            const early = await itself();
            assert.equal(early.booked, 0, JSON.stringify(early));
            // Asked first: what is refused is written down as no deed of the run.
            assert.deepEqual(begun, []);
            for (const words of [/RENT.*-850\.00/u, /FUEL/u])
              assert.match(
                why(early, words),
                /what it would have done was not looked at for it/u,
              );
            assert.deepEqual(await entries(), []);

            // No row of the last 31 days yet, so nothing was looked at.
            const yesterday = new Date(Date.now() - 86_400_000)
              .toISOString()
              .slice(0, 10);
            assert.match(
              (await look(COMPANY))[0]!.says.join(' '),
              /because there is no row yet to look at/u,
            );
            assert.equal((await itself()).booked, 0);
            // Looked at for another company alone.
            const theirs = await line(yesterday, 100, 'LOOKED AT', other);
            await look(other);
            await gone(theirs);
            assert.equal((await itself()).booked, 0);
            await line(yesterday, 100, 'LOOKED AT');

            const [seen] = await look(COMPANY);
            assert.match(
              seen!.says.join(' '),
              /the rule may go by itself in this company, for what is exact alone/u,
            );
            const run = await newRun();
            const said = await itself(run);
            assert.equal(said.booked, 3, JSON.stringify(said));
            assert.match(why(said, /LOAN/u), /an earlier line/u);
            assert.match(
              why(said, /OFFICE/u),
              /“Office” asks a person every time/u,
            );
            assert.match(why(said, /-851\.00/u), /“Rent” almost fits/u);
            assert.deepEqual(
              (await entries()).sort(),
              [
                `${april} manual 1010C100000 6100D12000 2500D88000`,
                `${april} manual 1010C85000 6000D85000`,
                `${may} manual 1010C10001 6000D8001 6100D2000`,
              ].sort(),
            );
            for (const row of [rent, fuel, loan])
              assert.equal(await matched(row), 'Yes');
            for (const row of [office, odd])
              assert.equal(await matched(row), 'No');
            // Every part of it is the AI's in the books, in that run, and no press.
            assert.deepEqual(
              await w.asOwner(
                `SELECT DISTINCT m.by_itself AS itself, m.proof->>'run' = $1 AS run, f.by_itself AS matched, i.channel,
                        m.proof#>>'{exact,others}' AS others
                   FROM platform.row_makes m
                   JOIN platform.ledger_entries x ON x.record_id = m.record_id
                   JOIN platform.trust_action_invocations i ON i.invocation_id = x.operation_receipt_id
                   JOIN platform.bank_reconciliation_matches b ON b.line_id::text = m.row_key AND b.live
                   JOIN platform.bank_match_proofs f ON f.match_set = b.match_set`,
                [run],
              ),
              [
                {
                  itself: true,
                  run: true,
                  matched: true,
                  channel: 'AGENT',
                  others: '0',
                },
              ],
            );
            const listed = (await p.read(MADE)).rows;
            assert.deepEqual(
              listed.map(({ text: one }) => one[ROW_MAKES.alone]),
              ['Yes', 'Yes', 'Yes'],
            );
            // Nothing twice, in the same run or another.
            // The month after goes by the balance that is left; then nothing twice.
            assert.equal((await itself(run)).booked, 1);
            assert.equal(await matched(next), 'Yes');
            assert.deepEqual(await entries(), [
              `${may} manual 1010C100000 6100D11560 2500D88440`,
            ]);
            assert.equal((await itself(run)).booked, 0);
            assert.deepEqual(await entries(), []);
            // A person undoes it as any other booking, and no rule books it again.
            const [made] = await w.asOwner<{ rowId: string }>(
              'SELECT make_id::text AS "rowId" FROM platform.row_makes WHERE row_key=$1',
              [fuel],
            );
            const back = await p.undoOf(made!);
            assert.match(
              await p.yes(p.made, back.html),
              /The booking is undone/u,
            );
            const after = await itself();
            assert.equal(after.booked, 0);
            assert.match(
              why(after, /FUEL STOP 12/u),
              /was undone, so a person books it/u,
            );
            await entries();
            // The database refuses it alone too, where the program is told nothing of it.
            const [told] = await w.asOwner<{ text: string }>(
              "SELECT pg_get_functiondef('platform.row_makes_of(uuid,uuid,text,text[])'::regprocedure) AS text",
            );
            await w.asOwner(
              told!.text.replace(
                'IF person IS NULL OR',
                'IF of_thing IS NOT NULL OR person IS NULL OR',
              ),
            );
            const blind = await itself();
            await w.asOwner(told!.text);
            assert.equal(blind.booked, 0, JSON.stringify(blind));
            assert.match(why(blind, /FUEL STOP 12/u), /A person is asked/u);
            assert.deepEqual(await entries(), []);
          },
        );

        await t.test(
          'only in an open run of the person it is done for',
          async () => {
            await fresh();
            await line(march, -1_000, 'FUEL A');
            // No line of a bank, so the match does not ask a second time.
            const log = await w.world.invoke(`${LOG}_create`, {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              relations: {},
              values: { [`${NS}:field.${LOG}_place`]: 'North pier 7' },
            } as never);
            assert.equal(log.outcome, 'succeeded', JSON.stringify(log));
            // There was no log to look at before.
            assert.match(
              why(await itself(), /North pier 7/u),
              /A person is asked/u,
            );
            await entries();
            await line(march, -1_010, 'FUEL A');
            await look(COMPANY);
            const [stranger] = await w.asOwner<{ id: string }>(
              `SELECT principal_id AS id FROM platform.current_policy_memberships WHERE revoked_at IS NULL
                  AND principal_id <> (SELECT principal_id FROM platform.row_makes LIMIT 1) LIMIT 1`,
            );
            for (const run of [
              await newRun('done'),
              await newRun('open', stranger!.id),
              randomUUID(),
            ]) {
              const said = await itself(run);
              assert.equal(said.booked, 0, JSON.stringify(said));
              for (const words of [/FUEL A/u, /North pier 7/u])
                assert.match(why(said, words), /A person is asked/u);
            }
            assert.deepEqual(await entries(), []);
            assert.equal((await itself()).booked, 2);
            assert.equal((await entries()).length, 1);
          },
        );

        await t.test(
          'what the company said of the account holds over the rule',
          async () => {
            await fresh();
            await line(march, -85_000, 'RENT TILL', COMPANY, '1000');
            await line(march, -9_000, 'FUEL TILL ROAD', COMPANY, '1020');
            const small = await line(march, -8_000, 'FUEL B', COMPANY, '1000');
            const said = await itself();
            assert.match(
              why(said, /FUEL TILL ROAD/u),
              /It may be money between your own accounts: “Till”/u,
            );
            assert.match(
              why(said, /RENT TILL/u),
              /For this account your company asks a person above 500\.00/u,
              JSON.stringify(said),
            );
            await line(march, -9_100, 'FUEL C', COMPANY, '1020');
            assert.match(
              why(await itself(), /FUEL C/u),
              /For this account your company asks a person every time/u,
            );
            assert.equal(await matched(small), 'Yes');
            await entries();
          },
        );

        await t.test(
          'nothing goes alone while another own company was not looked at',
          async () => {
            await fresh();
            const row = await line(march, -8_100, 'FUEL D');
            const theirs = await line(march, 5_000, 'CAME', other);
            const said = await itself();
            assert.equal(said.booked, 0, JSON.stringify(said));
            assert.match(
              why(said, /FUEL D/u),
              /Not every other company of yours was looked at/u,
            );
            await gone(theirs);
            assert.equal((await itself()).booked, 1);
            assert.equal(await matched(row), 'Yes');
            await entries();
          },
        );

        await t.test(
          'the limits of the AI count what the run did, each deed written down first',
          async () => {
            await fresh();
            await w.asOwner(
              `INSERT INTO platform.agent_limits(tenant_id,environment_id,company_id,kinds,how,only_alone,above_currency,above_amount,added_by)
                 VALUES ($1,$2,$3,'{moneyMoving}','ask',true,'CAD',30000,gen_random_uuid())`,
              [w.tenantId, w.environmentId, COMPANY],
            );
            for (const [at, words] of ['FUEL K', 'FUEL L', 'FUEL M'].entries())
              await line(march, -12_000 - at, words);
            begun.length = 0;
            const said = await itself();
            // 120.00 and 120.01 are within 300.00, and 120.02 more is not.
            assert.equal(said.booked, 2, JSON.stringify(said));
            assert.match(
              said.left.find(({ what }) => /-120\./u.test(what))!.why,
              /wants a person to say yes/u,
            );
            assert.deepEqual(
              begun.map(({ amount }) => amount),
              (await entries()).map((one) => /1010C(\d+)/u.exec(one)![1]),
            );
            // What the run did before counts too.
            const more = await itself(undefined, COMPANY, [
              {
                kinds: ['moneyMoving'],
                recordTypeIds: [],
                amount: { currency: 'CAD', amount: 29_999n },
                cleared: () => false,
              },
            ]);
            assert.equal(more.booked, 0);
            assert.deepEqual(await entries(), []);
            await w.asOwner(
              'ALTER TABLE platform.agent_limits DISABLE TRIGGER USER',
            );
            await w.asOwner('DELETE FROM platform.agent_limits');
            await w.asOwner(
              'ALTER TABLE platform.agent_limits ENABLE TRIGGER USER',
            );
          },
        );

        await t.test(
          'a bill that comes after the look is found behind the locks, and nothing is booked',
          async () => {
            await fresh();
            const row = await line(march, -13_333, 'FUEL Z');
            const supplier = await w.supplier('Late Paper');
            const said = await itself(undefined, COMPANY, [], () =>
              w.bill(supplier, 'Fuel', '133.33', march),
            );
            assert.match(
              why(said, /FUEL Z/u),
              /of Late Paper, 133\.33 from [\d-]+, is open/u,
              JSON.stringify(said),
            );
            assert.equal(await matched(row), 'No');
            // The bill's own entry alone.
            assert.equal(
              (await entries()).filter((one) => /1010/u.test(one)).length,
              0,
            );
          },
        );
      },
    );
  },
);
