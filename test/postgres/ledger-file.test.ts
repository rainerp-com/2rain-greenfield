// postgres-suite: postgres-583 (estimate 138 s)
/**
 * LEDGER-FILE-1 on PostgreSQL, the whole ledger as one file. The rental
 * company's cash: 105.00 at the start, 7.00 in, 112.00 at the end. A month of
 * the repair shop: debits equal credits to the cent, each closing balance is
 * the trial balance's, and two currencies stand apart. An entry that is posted
 * meanwhile is not in the file, not even in part.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { csvSheet } from '../../apps/web/src/list-declaration.js';
import { LedgerFileBrokenError } from '../../packages/postgres-provider/src/ledger-file-read.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { cents, ledgerFileWorld, sum } from '../helpers/ledger-file-world.js';
import { DRAFT, withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { withoutHomeCurrency } from '../helpers/other-currency.js';

const MARCH = { from: '2025-03-01', through: '2025-03-31' };
const JOURNAL_READ = [
  'northstar.ledger:permission.journal_read',
  'northstar.ledger:capability.journal',
] as const;
const OWN_RESULT = [
  'northstar.ledger:permission.own_result_read',
  'northstar.ledger:capability.own_result',
] as const;
const REPORTS_READ = [
  'northstar.app:permission.bookkeeping_report_read',
  'northstar.app:entity.legal_entity',
] as const;

test(
  'LEDGER-FILE-1: the whole ledger of a company as one file',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks('ledger-file', [], async (books) => {
      const w = await ledgerFileWorld(books);
      const rental = await w.company('RENTAL', 'Harbour Rentals');
      const shop = await w.company('SHOP', 'Corner Repairs');
      await w.write(rental, '2025-02-10', [
        ['1000', 'D', 10500],
        ['3000', 'C', 10500],
      ]);
      await w.write(rental, '2025-03-05', [
        ['1000', 'D', 700],
        ['4000', 'C', 700],
      ]);

      await t.test('cash: 105.00, 7.00 in, 112.00', async () => {
        const { answer, head, rows } = await w.whole(rental, MARCH);
        assert.equal(answer.kind, 'sent');
        assert.deepEqual(
          [head?.from, head?.through, head?.lines],
          [MARCH.from, MARCH.through, 2],
        );
        assert.deepEqual(
          rows.map(({ row, currency, code, label, day, balance, line }) => [
            row,
            currency,
            code,
            label,
            day,
            ...(line ? [line.entry, line.kind, line.words, line.from] : []),
            ...(line ? [line.debit, line.credit] : []),
            balance,
          ]),
          [
            ['opening', 'CAD', '1000', 'Till', '2025-03-01', '105.00'],
            [
              'line',
              'CAD',
              '1000',
              'Till',
              '2025-03-05',
              '2',
              'manual',
              '',
              'none',
              '7.00',
              '0.00',
              '112.00',
            ],
            ['closing', 'CAD', '1000', 'Till', '2025-03-31', '112.00'],
            ['opening', 'CAD', '3000', 'Owner', '2025-03-01', '-105.00'],
            ['closing', 'CAD', '3000', 'Owner', '2025-03-31', '-105.00'],
            ['opening', 'CAD', '4000', 'Sales', '2025-03-01', '0.00'],
            [
              'line',
              'CAD',
              '4000',
              'Sales',
              '2025-03-05',
              '2',
              'manual',
              '',
              'none',
              '0.00',
              '7.00',
              '-7.00',
            ],
            ['closing', 'CAD', '4000', 'Sales', '2025-03-31', '-7.00'],
          ],
          'the ledger is not the one worked out by hand',
        );
      });

      // The shop: a year before, a January, and a March of 130 jobs.
      await w.write(shop, '2024-11-20', [
        ['1010', 'D', 50000],
        ['4000', 'C', 50000],
      ]);
      await w.write(shop, '2025-01-15', [
        ['6000', 'D', 90000],
        ['1010', 'C', 90000],
      ]);
      const jobs = Array.from({ length: 130 }, (_, n) => 1001 + n * 7);
      for (const [n, amount] of jobs.entries())
        await w.write(
          shop,
          `2025-03-${String((n % 31) + 1).padStart(2, '0')}`,
          [
            ['1010', 'D', amount],
            ['4000', 'C', amount],
          ],
        );
      const memo = '=SUM(A1:A9)';
      const draft = await w.journal(
        '2025-03-20',
        memo,
        [
          ['6000', 'D', '12.34'],
          ['1010', 'C', '12.34'],
        ],
        shop,
      );
      await w.write(
        shop,
        '2025-03-20',
        [
          ['6000', 'D', 1234],
          ['1010', 'C', 1234],
        ],
        'CAD',
        { type: DRAFT, record: draft },
      );
      // Books that held several currencies before there was a home currency stay apart.
      await withoutHomeCurrency(books.pool, shop);
      await w.write(
        shop,
        '2025-03-21',
        [
          ['1010', 'D', 5000],
          ['4000', 'C', 5000],
        ],
        'USD',
      );

      await t.test(
        'a month of the shop is whole, balances, and is the trial balance',
        async () => {
          const { rows } = await w.whole(shop, MARCH);
          const lines = rows.filter(({ row }) => row === 'line');
          assert.equal(lines.length, 2 * (130 + 2), 'lines are missing');
          for (const [currency, moved] of [
            ['CAD', sum(jobs) + 1234],
            ['USD', 5000],
          ] as const) {
            const own = lines.filter((one) => one.currency === currency);
            assert.deepEqual(
              [
                sum(own.map(({ line }) => cents(line!.debit))),
                sum(own.map(({ line }) => cents(line!.credit))),
              ],
              [moved, moved],
              `${currency}: debits and credits are not equal`,
            );
          }
          // The trial balance of that day, from its own page.
          const trial = await w.page(shop, 'trial_balance', {
            asOf: MARCH.through,
          });
          const accounts = trial.filter((row) => row.length === 6);
          assert.ok(accounts.length > 4);
          assert.deepEqual(
            rows
              .filter(
                ({ row, balance }) => row === 'closing' && cents(balance) !== 0,
              )
              .map((one) => [
                one.currency,
                one.code,
                one.label,
                cents(one.balance),
              ]),
            accounts.map((row) => [
              row[0],
              row[1],
              row[2],
              cents(row[4]!) - cents(row[5]!),
            ]),
            'the closing balances are not the trial balance',
          );
          assert.ok(
            rows.some(
              (one) =>
                one.label === 'Prior years’ earnings' &&
                one.balance === '-500.00',
            ),
            'what was earned in the year before is missing',
          );
        },
      );

      await t.test(
        'the words of a journal and what it is called; no words start a formula',
        async () => {
          const { rows } = await w.whole(shop, MARCH);
          const [found, ...more] = rows.filter(({ line }) => line?.words);
          assert.equal(more.length, 1);
          assert.equal(found!.day, '2025-03-20');
          assert.equal(found!.line!.words, memo);
          const { from } = found!.line!;
          assert.ok(typeof from === 'object', 'the journal has no name');
          assert.equal(from.type, DRAFT);
          assert.match(from.name, /\S/u);
          assert.equal(
            csvSheet([[found!.line!.words, '-5.00']]),
            `'${memo},-5.00\r\n`,
            'words that begin with = could become a formula',
          );
        },
      );

      await t.test(
        'an entry posted while the file is made is wholly out, then wholly in',
        async () => {
          const read = async (between?: () => Promise<unknown>) => {
            const { answer, rows, parts } = await w.whole(
              shop,
              MARCH,
              'manager',
              { lines: 50_000, part: 7 },
              (part) => (part === 3 ? between?.() : undefined),
            );
            assert.equal(answer.kind, 'sent');
            assert.ok(parts > 10, 'the file was not read in parts');
            return rows.filter(({ row }) => row === 'line');
          };
          const before = await read();
          const during = await read(() =>
            w.write(shop, '2025-03-22', [
              ['1010', 'D', 31],
              ['4000', 'C', 31],
            ]),
          );
          assert.deepEqual(
            during,
            before,
            'a part of an entry posted meanwhile is in the file',
          );
          assert.equal((await read()).length, before.length + 2);
        },
      );

      await t.test('too many lines: no file, and what would fit', async () => {
        const few = { lines: 20, part: 7 };
        const { answer, head } = await w.whole(shop, MARCH, 'manager', few);
        assert.equal(head, null, 'a file that is cut was begun');
        assert.equal(answer.kind, 'tooMany');
        assert.ok(answer.kind === 'tooMany' && answer.fits);
        const fits = await w.whole(
          shop,
          { from: MARCH.from, through: answer.fits },
          'manager',
          few,
        );
        assert.equal(
          fits.answer.kind,
          'sent',
          'the period it names does not fit',
        );
      });

      await t.test('days of two years, or in the wrong order', async () => {
        const two = await w.whole(shop, {
          from: '2024-12-01',
          through: '2025-01-31',
        });
        assert.equal(two.head, null);
        assert.deepEqual(two.answer, {
          kind: 'twoYears',
          from: '2024-12-01',
          through: '2025-01-31',
          fiscal: '2025-01-01',
        });
        for (const [ask, kind] of [
          [{ from: '2025-03-31', through: '2025-03-01' }, 'wrongDays'],
          [{ from: '2025-3-1' }, 'badDate'],
        ] as const)
          assert.equal((await w.whole(shop, ask)).answer.kind, kind);
        // Without a first day the file begins with the year.
        const year = await w.whole(shop, { through: '2025-03-31' });
        assert.equal(year.head?.from, '2025-01-01');
      });

      await t.test(
        'lines that do not reach the closing balance break the file off',
        async () => {
          // A line is lost on its way.
          const text = (
            await w.pool.query<{ text: string }>(
              "SELECT pg_get_functiondef('platform.ledger_file_lines(uuid,uuid,bigint,text,date,date,text,uuid,boolean,jsonb,integer)'::regprocedure) AS text",
            )
          ).rows[0]!.text;
          const planted = text.replace(
            'AND (NOT only_flow OR',
            'AND x.entry_number <> 9 AND (NOT only_flow OR',
          );
          assert.notEqual(planted, text);
          await w.pool.query(planted);
          try {
            const lost = await w.whole(shop, MARCH);
            assert.deepEqual(
              [lost.answer.kind, lost.head],
              ['failed', null],
              'a file with a line missing was sent as whole',
            );
            // Begun already, it is never answered as sent, nor as not begun.
            await assert.rejects(
              w.whole(shop, MARCH, 'manager', { lines: 50_000, part: 7 }),
              LedgerFileBrokenError,
              'a file that was broken off looks whole',
            );
          } finally {
            await w.pool.query(text);
          }
          assert.equal((await w.whole(shop, MARCH)).answer.kind, 'sent');
        },
      );

      await t.test('rights', async (r) => {
        const principal = await w.as('buyer', (view) =>
          Promise.resolve(
            trustedContextForRequestRuntimeView(view).principalId,
          ),
        );
        const scope = [w.tenantId, w.environmentId];
        const all = (
          await w.pool.query<{ p: string; r: string }>(
            `SELECT DISTINCT permission_id AS p, resource_id AS r FROM platform.current_policy_permission_grants
              WHERE revoked_at IS NULL AND tenant_id = $1`,
            [w.tenantId],
          )
        ).rows.map(({ p, r: resource }) => [p, resource] as const);
        /** From now on the second person has exactly these rights, here. */
        const holds = async (
          company: string,
          grants: readonly (readonly [string, string])[],
        ) => {
          await w.pool.query(
            'UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE principal_id = $1 AND revoked_at IS NULL',
            [principal],
          );
          const id = randomUUID();
          await w.pool.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
            [...scope, id, `file-${id.slice(0, 8)}`],
          );
          await w.pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT $1,$2,$3,g->>0,g->>1 FROM jsonb_array_elements($4::jsonb) g`,
            [...scope, id, JSON.stringify(grants)],
          );
          await w.pool.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
            [...scope, principal, id, company],
          );
        };
        const without = (...left: readonly string[]) =>
          all.filter(([permission]) => !left.includes(permission));
        const file = (company: string) => w.whole(company, MARCH, 'buyer');

        await r.test(
          'another company reads as one that is not there',
          async () => {
            await holds(rental, all);
            assert.equal((await file(rental)).answer.kind, 'sent');
            const [theirs, nobody] = [
              await file(shop),
              await file(randomUUID()),
            ];
            assert.equal(
              theirs.head,
              null,
              'the books of another company were sent',
            );
            assert.deepEqual(theirs.answer, { kind: 'unavailable' });
            assert.deepEqual(theirs, nobody, 'the refusal tells them apart');
          },
        );
        /** The database asked by itself, without the reader over it. */
        const asked = (company: string) =>
          w.as('buyer', async (view) => {
            const client = await w.pool.connect();
            const access = [
              company,
              view.release.releaseId,
              view.pointer.fence,
              view.entryPolicyVersion,
            ];
            try {
              await client.query('BEGIN READ ONLY');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [...scope, principal],
              );
              const one = async (sql: string) =>
                (await client.query<{ a: unknown }>(sql, access)).rows[0]!.a;
              return {
                accounts: await one(
                  "SELECT platform.ledger_file_accounts($1,$2,$3,$4,'2025-03-01','2025-03-31',NULL,50000) AS a",
                ),
                lines: (await one(
                  "SELECT platform.ledger_file_lines($1,$2,$3,$4,'2025-03-01','2025-03-31',NULL,NULL,false,NULL,5000) AS a",
                )) as { source: boolean; record: string | null }[] | null,
              };
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          });
        await r.test(
          'without the right to the ledger reports: nothing',
          async () => {
            for (const missing of [JOURNAL_READ[0], REPORTS_READ[0]]) {
              await holds(rental, without(missing));
              const none = await file(rental);
              assert.equal(
                none.head,
                null,
                `the ledger was sent without ${missing}`,
              );
              assert.equal(none.answer.kind, 'unavailable');
            }
            // The database asked alone gives nothing either; with the right
            // it does.
            await holds(rental, all);
            assert.notEqual((await asked(rental)).accounts, null);
            assert.equal((await asked(rental)).lines?.length, 2);
            await holds(rental, without(JOURNAL_READ[0]));
            const { accounts, lines } = await asked(rental);
            assert.equal(accounts, null, 'the database gave the balances');
            assert.equal(lines, null, 'the database gave the lines');
          },
        );
        await r.test('with only “own result”: nothing', async () => {
          await holds(rental, [OWN_RESULT]);
          const none = await file(rental);
          assert.deepEqual(
            [none.answer.kind, none.head],
            ['unavailable', null],
          );
          const { accounts, lines } = await asked(rental);
          assert.deepEqual(
            [accounts, lines],
            [null, null],
            'the books were read with only “own result”',
          );
        });
        await r.test(
          'a document this person may not open has no name',
          async () => {
            await holds(
              shop,
              all.filter(([, resource]) => !resource.startsWith(DRAFT)),
            );
            const words = async () => {
              const { answer, rows } = await file(shop);
              assert.equal(answer.kind, 'sent');
              return rows.flatMap(({ line }) =>
                line && line.from !== 'none' ? [line] : [],
              );
            };
            assert.deepEqual(
              (await words()).map((one) => [one.words, one.from, one.debit]),
              [
                ['', 'withheld', '0.00'],
                ['', 'withheld', '12.34'],
              ],
              'the words of a journal this person may not open were sent',
            );
            assert.deepEqual(
              (await asked(shop))
                .lines!.filter(({ source }) => source)
                .map(({ record }) => record),
              [null, null],
              'the database named a document this person may not open',
            );
            // Put away, it has no name on the page, and none in the file.
            await holds(shop, all);
            assert.deepEqual(
              (await words()).map((one) => one.words),
              [memo, memo],
            );
            const drafts = w.table(DRAFT).name;
            await w.pool.query(
              `UPDATE ${drafts} SET archived_at = now() WHERE record_id = $1`,
              [draft],
            );
            assert.deepEqual(
              (await words()).map((one) => [one.words, one.from]),
              [
                ['', 'withheld'],
                ['', 'withheld'],
              ],
              'the words of a journal that was put away were sent',
            );
          },
        );
      });
    });
  },
);
