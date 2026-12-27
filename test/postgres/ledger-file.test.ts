// postgres-suite: postgres-730 (estimate 90 s)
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

import {
  LedgerFileBrokenError,
  type LedgerFileRow,
} from '../../packages/postgres-provider/src/ledger-file-read.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  cents,
  ledgerFileWorld,
  ledgerRows,
  sum,
} from '../helpers/ledger-file-world.js';
import { DRAFT, withMonthlyBooks } from '../helpers/monthly-books-world.js';

const MARCH = { from: '2025-03-01', through: '2025-03-31' };
const JOURNAL_READ = [
  'northstar.ledger:permission.journal_read',
  'northstar.ledger:capability.journal',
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
        const file = await w.whole(rental, MARCH);
        assert.equal(file.status, 200, file.text.slice(0, 300));
        assert.match(
          file.file ?? '',
          /^whole-ledger-harbour-rentals-2025-03-01-2025-03-31-\d{4}-\d\d-\d\d\.csv$/u,
        );
        assert.deepEqual(file.cells().slice(0, 3), [
          ['Whole ledger', 'Harbour Rentals'],
          ['From', '2025-03-01'],
          ['Through', '2025-03-31'],
        ]);
        assert.deepEqual(
          ledgerRows(file.cells()).map((row) => Object.values(row)),
          [
            [
              'CAD',
              '1000',
              'Till',
              'Opening balance',
              '2025-03-01',
              '',
              '',
              '',
              '',
              '',
              '',
              '105.00',
            ],
            [
              'CAD',
              '1000',
              'Till',
              'Entry',
              '2025-03-05',
              '2',
              'By hand',
              '',
              '',
              '7.00',
              '0.00',
              '112.00',
            ],
            [
              'CAD',
              '1000',
              'Till',
              'Closing balance',
              '2025-03-31',
              '',
              '',
              '',
              '',
              '',
              '',
              '112.00',
            ],
            [
              'CAD',
              '3000',
              'Owner',
              'Opening balance',
              '2025-03-01',
              '',
              '',
              '',
              '',
              '',
              '',
              '-105.00',
            ],
            [
              'CAD',
              '3000',
              'Owner',
              'Closing balance',
              '2025-03-31',
              '',
              '',
              '',
              '',
              '',
              '',
              '-105.00',
            ],
            [
              'CAD',
              '4000',
              'Sales',
              'Opening balance',
              '2025-03-01',
              '',
              '',
              '',
              '',
              '',
              '',
              '0.00',
            ],
            [
              'CAD',
              '4000',
              'Sales',
              'Entry',
              '2025-03-05',
              '2',
              'By hand',
              '',
              '',
              '0.00',
              '7.00',
              '-7.00',
            ],
            [
              'CAD',
              '4000',
              'Sales',
              'Closing balance',
              '2025-03-31',
              '',
              '',
              '',
              '',
              '',
              '',
              '-7.00',
            ],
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
          const file = await w.whole(shop, MARCH);
          const rows = ledgerRows(file.cells());
          const lines = rows.filter((row) => row.Line === 'Entry');
          assert.equal(lines.length, 2 * (130 + 2), 'lines are missing');
          for (const [currency, moved] of [
            ['CAD', sum(jobs) + 1234],
            ['USD', 5000],
          ] as const) {
            const own = lines.filter((row) => row.Currency === currency);
            assert.deepEqual(
              [
                sum(own.map((row) => cents(row.Debit))),
                sum(own.map((row) => cents(row.Credit))),
              ],
              [moved, moved],
              `${currency}: debits and credits are not equal`,
            );
          }
          // The trial balance of that day, page by page, from its own page.
          const trial = await w.report(shop, 'trial_balance', {
            asOf: MARCH.through,
          });
          const cells = trial.cells();
          const at = cells.findIndex((row) => row[0] === 'Account balances');
          const end = cells.findIndex(
            (row) => row[0] === 'Whole trial balance',
          );
          assert.deepEqual(
            rows
              .filter(
                (row) =>
                  row.Line === 'Closing balance' && cents(row.Balance) !== 0,
              )
              .map((row) => [
                row.Currency,
                row['Account code'],
                row['Account name'],
                cents(row.Balance),
              ]),
            cells
              .slice(at + 2, end - 1)
              .map((row) => [
                row[0],
                row[1],
                row[2],
                cents(row[4]!) - cents(row[5]!),
              ]),
            'the closing balances are not the trial balance',
          );
          assert.ok(
            rows.some(
              (row) =>
                row['Account name'] === 'Prior years’ earnings' &&
                row.Balance === '-500.00',
            ),
            'what was earned in the year before is missing',
          );
        },
      );

      await t.test(
        'the words of a journal and what it is called; no words start a formula',
        async () => {
          const file = await w.whole(shop, MARCH);
          assert.ok(
            file.text.includes(`,'${memo},`),
            'words that begin with = could become a formula',
          );
          const line = ledgerRows(file.cells()).find(
            (row) => row.Words !== '',
          )!;
          assert.equal(line.Date, '2025-03-20');
          assert.match(line['Came from'], /\S/u);
          assert.notEqual(line['Came from'], 'Withheld');
          assert.match(
            file.text,
            /,-\d+\.\d\d\r\n/u,
            'a negative balance is no longer a number',
          );
        },
      );

      const as = <T>(
        work: (
          view: Parameters<typeof w.app.runtime.ledgerFiles.whole>[0],
        ) => Promise<T>,
        actor = 'manager',
      ) =>
        w.app.runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          work,
        );
      const files = w.app.runtime.ledgerFiles;

      await t.test(
        'an entry posted while the file is made is wholly out, then wholly in',
        async () => {
          const read = async (between?: () => Promise<unknown>) => {
            const found: LedgerFileRow[] = [];
            let parts = 0;
            const answer = await as((view) =>
              files.whole(
                view,
                { company: shop, ...MARCH },
                {
                  start: () => undefined,
                  async rows(rows) {
                    found.push(...rows);
                    parts += 1;
                    if (parts === 3) await between?.();
                  },
                },
                { lines: 50_000, part: 7 },
              ),
            );
            assert.equal(answer.kind, 'sent');
            assert.ok(parts > 10, 'the file was not read in parts');
            return found.filter(({ row }) => row === 'line');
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
        let begun = 0;
        const answer = await as((view) =>
          files.whole(
            view,
            { company: shop, ...MARCH },
            { start: () => void (begun += 1), rows: () => undefined },
            { lines: 20, part: 7 },
          ),
        );
        assert.equal(begun, 0, 'a file that is cut was begun');
        assert.equal(answer.kind, 'tooMany');
        assert.ok(answer.kind === 'tooMany' && answer.fits);
        const fits = await as((view) =>
          files.whole(
            view,
            { company: shop, from: MARCH.from, through: answer.fits! },
            { start: () => undefined, rows: () => undefined },
            { lines: 20, part: 7 },
          ),
        );
        assert.equal(fits.kind, 'sent', 'the period it names does not fit');
      });

      await t.test('days of two years, or in the wrong order', async () => {
        const two = await w.whole(shop, {
          from: '2024-12-01',
          through: '2025-01-31',
        });
        assert.equal(two.status, 422);
        assert.equal(two.file, null);
        assert.match(two.text, /two financial years.*2025-01-01/su);
        assert.equal(
          (await w.whole(shop, { from: '2025-03-31', through: '2025-03-01' }))
            .status,
          422,
        );
        assert.equal((await w.whole(shop, { from: '2025-3-1' })).status, 422);
        // Without a first day the file begins with the year.
        const year = await w.whole(shop, { through: '2025-03-31' });
        assert.deepEqual(year.cells()[1], ['From', '2025-01-01']);
      });

      await t.test(
        'lines that do not reach the closing balance break the file off',
        async () => {
          const plain = w.app.runtime.ledgerFiles;
          const real = plain.whole;
          try {
            Object.assign(plain, {
              whole: async (...[view, ask, sink]: Parameters<typeof real>) =>
                real(view, ask, {
                  start: sink.start,
                  async rows(rows) {
                    await sink.rows(rows);
                    throw new LedgerFileBrokenError('broken');
                  },
                }),
            });
            await assert.rejects(
              w.whole(shop, MARCH),
              'a file that was broken off looks whole',
            );
          } finally {
            Object.assign(plain, { whole: real });
          }
          // The same found by the reader itself: a line is lost on its way.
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
            assert.equal(
              lost.file,
              null,
              'a file with a line missing was sent as whole',
            );
          } finally {
            await w.pool.query(text);
          }
          assert.ok((await w.whole(shop, MARCH)).file);
        },
      );

      await t.test('rights', async (r) => {
        const principal = await as(
          (view) =>
            Promise.resolve(
              trustedContextForRequestRuntimeView(view).principalId,
            ),
          'buyer',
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
            assert.equal((await file(rental)).status, 200);
            const [theirs, nobody] = [
              await file(shop),
              await file(randomUUID()),
            ];
            assert.equal(theirs.status, 404);
            assert.equal(
              theirs.file,
              null,
              'the books of another company were sent',
            );
            assert.equal(
              theirs.text,
              nobody.text,
              'the refusal tells them apart',
            );
            assert.match(theirs.text, /Report unavailable/u);
            assert.doesNotMatch(theirs.text, /Corner Repairs/u);
          },
        );
        /** The database asked by itself, without the reader over it. */
        const asked = (company: string) =>
          as(async (view) => {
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
          }, 'buyer');
        await r.test(
          'without the right to the ledger reports: nothing',
          async () => {
            for (const missing of [JOURNAL_READ[0], REPORTS_READ[0]]) {
              await holds(rental, without(missing));
              const none = await file(rental);
              assert.equal(
                none.file,
                null,
                `the ledger was sent without ${missing}`,
              );
              assert.equal(none.status, 404);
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
        await r.test(
          'a document this person may not open has no name',
          async () => {
            await holds(
              shop,
              all.filter(([, resource]) => !resource.startsWith(DRAFT)),
            );
            const read = await file(shop);
            assert.equal(read.status, 200, read.text.slice(0, 300));
            assert.doesNotMatch(
              read.text,
              /SUM\(A1/u,
              'the words of a journal this person may not open were sent',
            );
            const line = ledgerRows(read.cells()).find(
              (row) => row['Came from'] !== '',
            );
            assert.equal(line?.['Came from'], 'Withheld');
            assert.equal(line?.Debit, '0.00');
            assert.deepEqual(
              (await asked(shop))
                .lines!.filter(({ source }) => source)
                .map(({ record }) => record),
              [null, null],
              'the database named a document this person may not open',
            );
            // Put away, it has no name on the page, and none in the file.
            await holds(shop, all);
            assert.match((await file(shop)).text, /SUM\(A1/u);
            const drafts = w.table(DRAFT).name;
            await w.pool.query(
              `UPDATE ${drafts} SET archived_at = now() WHERE record_id = $1`,
              [draft],
            );
            assert.doesNotMatch(
              (await file(shop)).text,
              /SUM\(A1/u,
              'the words of a journal that was put away were sent',
            );
          },
        );
      });
    });
  },
);
