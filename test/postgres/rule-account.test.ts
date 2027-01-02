// postgres-suite: postgres-679 (estimate 122 s)
/**
 * RULE-ACCOUNT-1 on PostgreSQL: a posting rule of a company finds its account as a paper
 * does. Every company here opens its books by the operations people press (the first day,
 * the accounts), and no account is named by a row put in by hand: until this packet every
 * test did that, so none saw that no rule of a company could ever book. The type, a canal
 * toll, is made up; the paper beside it is a supplier's bill.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { ruleWorthWords } from '../../packages/postgres-provider/src/posting-rule-step.js';
import { changesInPlace } from '../helpers/last-function-text.js';
import {
  NS,
  supplierTypes,
  withMonthlyBooks,
  type MonthlyBooksWorld,
} from '../helpers/monthly-books-world.js';
import {
  DAY,
  FEE,
  FEES,
  ruleAccountWorld,
  TOLL,
  TOLLS,
} from '../helpers/rule-account-world.js';

const EXPENSE = ['6000', 'expense'] as const;
const OWED = ['2300', 'other_current_liability'] as const;
const PAYABLE = ['2000', 'payable'] as const;

test(
  'one record ID in two companies keeps the accounts and amount rights apart',
  { timeout: 900_000 },
  async () => {
    await withMonthlyBooks(
      'rule-account-company',
      [...TOLLS, ...FEES, supplierTypes()],
      async (w) => {
        const r = ruleAccountWorld(w);
        const here = await r.company('SUN');
        const there = await r.company('MOON');
        for (const c of [here, there]) {
          await c.begins();
          await c.account(...EXPENSE);
          await c.account(c === here ? '2300' : '2399', OWED[1]);
        }
        const same = await there.toll('81.37');
        await here.toll('23.45', 'CAD', TOLL, DAY, same);
        const single = await there.toll('92.41');
        const readHere =
          'This step books on 10 June 2026: CAD 23.45 to 6000 No 6000 (debit), CAD 23.45 to 2300 No 2300 (credit).';
        const readThere =
          'This step books on 10 June 2026: CAD 81.37 to 6000 No 6000 (debit), CAD 81.37 to 2399 No 2399 (credit).';
        assert.deepEqual(
          [await here.reads(same), await there.reads(same)],
          [readHere, readThere],
          'a preview mixed the companies of the same record ID',
        );
        await assert.rejects(here.reads(single), /ledger\.unavailable/u);
        // The same decisions as two roles would give, kept separate all the
        // way through the function that reads the books.
        const person = await w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) => Promise.resolve(view.principalId),
        );
        const db = await w.pool.connect();
        try {
          await db.query('BEGIN');
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
            [w.tenantId, w.environmentId, person],
          );
          await db.query('SET LOCAL ROLE north_star_runtime');
          const read = (company: string, amount: boolean) =>
            ruleWorthWords(
              db,
              w.releaseId,
              `${NS}:operation.${TOLL}_action_book`,
              same,
              company,
              amount,
            );
          assert.equal(await read(here.companyId, true), readHere);
          assert.equal(
            await read(there.companyId, false),
            'This step books on 10 June 2026 to 6000 No 6000 (debit), 2399 No 2399 (credit). You may not see the amount.',
          );
          assert.equal(await read(there.companyId, true), readThere);
          assert.equal(
            await read(here.companyId, false),
            'This step books on 10 June 2026 to 6000 No 6000 (debit), 2300 No 2300 (credit). You may not see the amount.',
          );
        } finally {
          await db.query('ROLLBACK');
          db.release();
        }
        assert.equal(await here.entries(), 0);
        assert.equal(await there.entries(), 0);
      },
    );
  },
);

test(
  'a rule of a company finds its account as a paper does',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks(
      'rule-account',
      [...TOLLS, ...FEES, supplierTypes()],
      async (w) => {
        const r = ruleAccountWorld(w);
        const supplier = await w.supplier('Rope works');
        const opened = async (
          code: string,
          accounts: readonly (readonly [code: string, kind: string])[],
        ) => {
          const c = await r.company(code);
          await c.begins();
          for (const [number, kind] of accounts) await c.account(number, kind);
          return c;
        };

        await t.test(
          'one account of each kind: the rule and the bill book, on the same one',
          async () => {
            const c = await opened('ONE', [EXPENSE, OWED, PAYABLE]);
            const toll = await c.toll('40');
            assert.equal(await c.step(toll), 'succeeded');
            assert.equal(await c.stage(toll), 'booked');
            assert.deepEqual(await c.lines(toll), [
              '6000 D 4000 CAD',
              '2300 C 4000 CAD',
            ]);
            const bill = await c.bill(supplier, '40');
            assert.ok(bill.id, bill.refused);
            assert.deepEqual(await c.lines(bill.id), [
              '6000 D 4000 CAD',
              '2000 C 4000 CAD',
            ]);
          },
        );

        await t.test(
          'the page says the day, the accounts and the amounts before the yes, and those are booked',
          async () => {
            const c = await opened('READ', [EXPENSE, OWED]);
            const toll = await c.toll('40');
            const page = w.recordUrl(TOLL, toll, {}, c.companyId);
            const asked = await w.visit(page, {
              operationId: `${NS}:operation.${TOLL}_action_book`,
              recordId: toll,
              expectedRevision: '1',
              idempotencyKey: randomUUID(),
            });
            const SAID =
              'This step books on 10 June 2026: CAD 40.00 to 6000 No 6000 (debit), CAD 40.00 to 2300 No 2300 (credit).';
            assert.ok(asked.text.includes(SAID), asked.text.slice(0, 900));
            const done = await w.visit(
              page,
              Object.fromEntries(
                Array.from(
                  asked.html.matchAll(
                    /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                  ),
                  ([, name, value]) => [name!, value!],
                ),
              ),
            );
            assert.equal(await c.stage(toll), 'booked', done.text);
            assert.deepEqual(await c.lines(toll), [
              '6000 D 4000 CAD',
              '2300 C 4000 CAD',
            ]);
            // Who may not see an amount of the record is told that, and may still press.
            const next = await c.toll('12.5');
            const person = await w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) => Promise.resolve(view.principalId),
            );
            const db = await w.pool.connect();
            let unseen: string | null;
            try {
              await db.query('BEGIN');
              await db.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [w.tenantId, w.environmentId, person],
              );
              await db.query('SET LOCAL ROLE north_star_runtime');
              unseen = await ruleWorthWords(
                db,
                w.releaseId,
                `${NS}:operation.${TOLL}_action_book`,
                next,
                c.companyId,
                false,
              );
            } finally {
              await db.query('ROLLBACK');
              db.release();
            }
            assert.equal(
              unseen,
              'This step books on 10 June 2026 to 6000 No 6000 (debit), 2300 No 2300 (credit). You may not see the amount.',
            );
            assert.equal(await c.step(next, 'book', TOLL, unseen), 'succeeded');
          },
        );

        await t.test(
          'two and none named: neither guesses, the rule says which two, and the record waits',
          async () => {
            const c = await opened('TWO', [
              EXPENSE,
              ['6010', 'expense'],
              OWED,
              PAYABLE,
            ]);
            const toll = await c.toll('40');
            assert.match(
              await c.step(toll),
              /2 active accounts for “Costs”: 6000 No 6000, 6010 No 6010\. .* Nothing was booked/u,
              'the rule guessed between two accounts',
            );
            assert.match(
              String((await c.bill(supplier, '40')).refused),
              /ledger\.ambiguousRole: northstar\.ledger:role\.expense/u,
              'the paper guessed between two accounts',
            );
            assert.equal(await c.entries(), 0);
            // It is not lost: the record stands where it stood, and goes later.
            assert.equal(await c.stage(toll), 'open');
            await c.switched('6010', 'expense', 'no');
            assert.equal(await c.step(toll), 'succeeded');
            assert.deepEqual(await c.lines(toll), [
              '6000 D 4000 CAD',
              '2300 C 4000 CAD',
            ]);
          },
        );

        await t.test(
          'no account: refused by its kind, and the press goes once it is there',
          async () => {
            const c = await opened('NONE', [EXPENSE]);
            const toll = await c.toll('12.5');
            assert.match(
              await c.step(toll),
              /no active account for “Other current debts” that takes CAD\. .* Nothing was booked/u,
              'the account of another company was found',
            );
            assert.equal(await c.stage(toll), 'open');
            assert.equal(await c.entries(), 0);
            await c.account(...OWED);
            assert.equal(await c.step(toll), 'succeeded');
            assert.deepEqual(await c.lines(toll), [
              '6000 D 1250 CAD',
              '2300 C 1250 CAD',
            ]);
          },
        );

        await t.test(
          'more than five of a kind: five are told, and how many there are',
          async () => {
            const c = await opened('SEVEN', [
              ...['6000', '6010', '6020', '6030', '6040', '6050', '6060'].map(
                (code) => [code, 'expense'] as const,
              ),
              OWED,
            ]);
            assert.match(
              await c.step(await c.toll('1')),
              /7 active accounts for “Costs”: 6000 No 6000, .*6040 No 6040 and 2 more\./u,
              'the rule guessed among seven accounts',
            );
          },
        );

        await t.test(
          'switched off between the reading and the press: nothing is booked, and nothing is lost',
          async () => {
            const c = await opened('OFF', [EXPENSE, OWED]);
            const toll = await c.toll('40');
            const read = await c.reads(toll);
            assert.equal(
              read,
              'This step books on 10 June 2026: CAD 40.00 to 6000 No 6000 (debit), CAD 40.00 to 2300 No 2300 (credit).',
            );
            await c.switched(...EXPENSE, 'no');
            assert.match(
              await c.step(toll, 'book', undefined, read),
              /no active account for “Costs” that takes CAD/u,
              'the account of another company was found',
            );
            assert.equal(await c.stage(toll), 'open');
            assert.equal(await c.entries(), 0);
            // Nor on another account than was read, though there is one to book on.
            await c.account('6010', 'expense');
            const other = await c.step(toll, 'book', undefined, read);
            assert.match(
              other,
              /changed since you read it, so nothing was booked\. It is now: .*6010 No 6010 \(debit\)/u,
              'it was booked on an account that nobody read',
            );
            assert.equal(await c.stage(toll), 'open');
            assert.equal(await c.entries(), 0);
            await c.switched('6010', 'expense', 'no');
            await c.switched(...EXPENSE, 'yes');
            assert.equal(
              await c.step(toll, 'book', undefined, read),
              'succeeded',
            );
          },
        );

        await t.test(
          'another company: each on its own account, and never on the other’s',
          async () => {
            const [here, there] = [
              await opened('HERE', [EXPENSE, OWED]),
              await opened('THERE', [EXPENSE]),
            ];
            const toll = await there.toll('40');
            assert.match(
              await there.step(toll),
              /no active account for “Other current debts”/u,
              'the account of another company was found',
            );
            assert.equal(await there.entries(), 0);
            await there.account('2399', OWED[1]);
            assert.equal(await there.step(toll), 'succeeded');
            assert.deepEqual(await there.lines(toll), [
              '6000 D 4000 CAD',
              '2399 C 4000 CAD',
            ]);
            // Two there are no question here.
            await there.account('6010', 'expense');
            assert.equal(await here.step(await here.toll('7')), 'succeeded');
            assert.equal(await here.entries(), 1);
          },
        );

        await t.test(
          'another currency: the one account that takes it, and none is no other',
          async () => {
            const c = await opened('ABROAD', [
              EXPENSE,
              OWED,
              ['1000', 'cash'],
              ['7100', 'exchange_gain'],
              ['7200', 'exchange_loss'],
            ]);
            await c.acted('currency_setup', {
              ...{ homeCurrency: 'CAD', currencies: 'USD', rateDays: '' },
              ...{ gainAccount: '7100', lossAccount: '7200' },
              ...{ monthGainAccount: '', monthLossAccount: '' },
              expectedSetup: '',
            });
            await c.acted('currency_rate', {
              ...{ currency: 'USD', date: DAY, rate: '1.4', sure: '' },
            });
            // An account that says no currency takes any.
            const toll = await c.toll('40', 'USD');
            assert.equal(await c.step(toll), 'succeeded');
            assert.deepEqual(await c.lines(toll), [
              '6000 D 4000 USD',
              '2300 C 4000 USD',
            ]);
            // A till is in the money of the books.
            const fee = await c.toll('9', 'USD', FEE);
            assert.match(
              await c.step(fee, 'book', FEE),
              /no active account for “Cash and bank” that takes USD/u,
            );
            assert.equal(await c.stage(fee, FEE), 'open');
            await c.account('1020', 'cash');
            await c.acted('currency_account', {
              account: '1020',
              currency: 'USD',
            });
            assert.equal(await c.step(fee, 'book', FEE), 'succeeded');
            assert.deepEqual(await c.lines(fee), [
              '6000 D 900 USD',
              '1020 C 900 USD',
            ]);
            // Of the two only one takes home money, so that is no question.
            const home = await c.toll('9', 'CAD', FEE);
            assert.equal(await c.step(home, 'book', FEE), 'succeeded');
            assert.deepEqual(await c.lines(home), [
              '6000 D 900 CAD',
              '1000 C 900 CAD',
            ]);
          },
        );

        await t.test(
          'taken back afterwards it goes to the account it was booked on',
          async () => {
            const c = await opened('BACK', [EXPENSE, OWED]);
            const toll = await c.toll('40');
            assert.equal(await c.step(toll), 'succeeded');
            // There are two now, so a new one would be refused; this one is told apart.
            await c.account('6010', 'expense');
            assert.equal(await c.renamed(toll, 'Lock eight'), 'succeeded');
            await c.switched(...EXPENSE, 'no');
            assert.equal(await c.step(toll, 'turn_back'), 'succeeded');
            assert.equal(await c.stage(toll), 'open');
            assert.deepEqual(await c.lines(toll), [
              '6000 D 4000 CAD',
              '2300 C 4000 CAD',
              '6000 C 4000 CAD',
              '2300 D 4000 CAD',
            ]);
            // Booked again, it goes to the one that is in use now.
            assert.equal(await c.step(toll), 'succeeded');
            assert.deepEqual((await c.lines(toll)).slice(4), [
              '6010 D 4000 CAD',
              '2300 C 4000 CAD',
            ]);
          },
        );

        await t.test(
          'no paper finds another account than before: the plan of before beside the plan of now',
          () => plansOfBefore(w, t),
        );
      },
    );
  },
);

/**
 * The plan of a paper as it stood before 0524 and as it stands, asked the same thing in
 * many states of the books: every mix of the names, the accounts of one kind and their
 * currencies. The answer, or the refusal, is the same text.
 */
async function plansOfBefore(
  w: MonthlyBooksWorld,
  t: { diagnostic: (said: string) => void },
) {
  const PLAN = 'north_star_internal.open_item_post_account_plan';
  const swaps = changesInPlace(
    PLAN,
    readFileSync('db/migrations/0524_rule_account.sql', 'utf8'),
  );
  assert.equal(swaps.length, 1);
  const [was, now] = swaps[0]!;
  const db = await w.pool.connect();
  const KINDS = ['cash', 'expense', 'loan'] as const;
  const seen = { booked: 0, refused: 0 };
  try {
    await db.query('BEGIN');
    await db.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
      [w.tenantId, w.environmentId],
    );
    const { rows } = await db.query<{ text: string }>(
      `SELECT pg_get_functiondef('${PLAN}(jsonb,uuid,uuid,jsonb,jsonb)'::regprocedure) AS text`,
    );
    const text = rows[0]!.text;
    assert.equal(text.split(now).length, 2, 'the plan of now is another text');
    await db.query(
      text.replace(now, () => was).replace(PLAN, `${PLAN}_before`),
    );
    const company = (
      await db.query<{ id: string }>(
        `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start,home_currency)
           VALUES ($1,$2,gen_random_uuid(),'2026-01-01','CAD') RETURNING company_id::text AS id`,
        [w.tenantId, w.environmentId],
      )
    ).rows[0]!.id;
    const ask = async (name: string, currency: string, kind: string) => {
      const role = `northstar.ledger:role.${kind}`;
      await db.query('SAVEPOINT ask');
      try {
        const { rows: told } = await db.query<{ plan: unknown }>(
          `SELECT ${name}($1,$2,'00000000-0000-4000-8000-00000000000a',$3,'[]') AS plan`,
          [
            JSON.stringify({
              item: {
                direction: 'payable',
                side: 'debit',
                scale: 2,
                entityId: 'a:entity.b',
                posting: { counterRole: { allowedRoleIds: [role] } },
              },
            }),
            company,
            JSON.stringify({
              currency,
              day: '2026-02-01',
              lines: [{ lineId: '1', role, base: '10' }],
            }),
          ],
        );
        await db.query('RELEASE SAVEPOINT ask');
        return JSON.stringify(told[0]!.plan);
      } catch (error) {
        await db.query('ROLLBACK TO SAVEPOINT ask');
        return String((error as Error).message);
      }
    };
    const put = async (kind: string, active: boolean, takes: string | null) =>
      (
        await db.query<{ id: string }>(
          `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label,takes_currency)
             VALUES ($1,$2,$3,gen_random_uuid(),(SELECT (1000+count(*))::text FROM platform.ledger_accounts WHERE company_id=$3),$4,$5,'x',$6)
             RETURNING account_id::text AS id`,
          [
            w.tenantId,
            w.environmentId,
            company,
            `northstar.ledger:role.${kind}`,
            active,
            takes,
          ],
        )
      ).rows[0]!.id;
    await put('payable', true, null);
    /** Each account of a kind: in use or not, and the one currency it says. */
    const ONE = [
      [true, null],
      [true, 'USD'],
      [false, null],
    ] as const;
    const mixes = [
      [],
      ...ONE.map((a) => [a]),
      ...ONE.flatMap((a) => ONE.map((b) => [a, b])),
    ];
    /** Which of them is named, and for which currency. */
    const NAMES = [
      [],
      [[0, null]],
      [[1, 'USD']],
      [
        [0, null],
        [1, 'USD'],
      ],
    ] as const;
    for (const kind of KINDS)
      for (const mix of mixes)
        for (const names of NAMES) {
          if (names.some(([at]) => at >= mix.length)) continue;
          await db.query('SAVEPOINT books');
          const ids: string[] = [];
          for (const [active, takes] of mix)
            ids.push(await put(kind, active, takes));
          for (const [at, currency] of names)
            await db.query(
              `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,currency_code,account_id)
                 VALUES ($1,$2,$3,$4,$5,$6)`,
              [
                w.tenantId,
                w.environmentId,
                company,
                `northstar.ledger:role.${kind}`,
                currency,
                ids[at],
              ],
            );
          for (const currency of ['CAD', 'USD', 'EUR']) {
            const [before, after] = [
              await ask(`${PLAN}_before`, currency, kind),
              await ask(PLAN, currency, kind),
            ];
            assert.equal(
              after,
              before,
              `a paper finds another account than before: ${JSON.stringify({ kind, mix, names, currency })}`,
            );
            seen[after.startsWith('{') ? 'booked' : 'refused'] += 1;
          }
          await db.query('ROLLBACK TO SAVEPOINT books');
        }
    t.diagnostic(JSON.stringify(seen));
    assert.ok(seen.booked > 50 && seen.refused > 50, JSON.stringify(seen));
  } finally {
    await db.query('ROLLBACK');
    db.release();
  }
}
