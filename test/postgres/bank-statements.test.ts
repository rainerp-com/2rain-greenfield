// postgres-suite: postgres-72 (estimate 80 s)
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  BankStatementRefusal,
  PostgresBankStatementGateway,
} from '../../packages/postgres-provider/src/bank-statements.js';
import type { DocumentScanner } from '../../packages/postgres-provider/src/document-content.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// ACCT-BANK-1 slice 1: bank statement import and matching. Two companies of one
// tenant use the SAME ledger account ids, so a missing company predicate shows.
// Each subtest works on its own amounts and dates, so one control's red stays in
// the subtest that declares it. The bank permissions are in no catalog until the
// Task that offers them ships, so the grant rows are hand-seeded (as the journal
// read was in slice 1a-i).

const MAPPING = {
  date: 'Date',
  dateFormat: 'YYYY-MM-DD' as const,
  amount: 'Amount',
  description: 'Description',
  reference: 'Reference',
};
const csv = (rows: readonly (readonly [string, string, string])[]) =>
  Buffer.from(
    'Date,Description,Amount,Reference\r\n' +
      rows
        .map(([day, amount, ref]) => `${day},Line ${ref},${amount},${ref}\r\n`)
        .join(''),
  );
const refused = (work: Promise<unknown>, code: string) =>
  assert.rejects(work, (error: unknown) => {
    assert.ok(error instanceof BankStatementRefusal, String(error));
    assert.equal(error.code, code);
    return true;
  });

test(
  'bank statement import and matching',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'bank-statements',
      async ({ pool, connection: c }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const slug = 'bank-statements';
        const app = await startComposedApplication({
          databaseUrl,
          port: 0,
          tenantSlug: slug,
        });
        const admin = await pool.connect();
        const runtime = new pg.Pool({
          ...c,
          user: 'north_star_runtime',
          max: 2,
        });
        const scannerPool = new pg.Pool({
          ...c,
          user: 'north_star_document_scanner',
          max: 1,
        });
        try {
          const b = randomUUID();
          const world = worldOver(app.runtime, slug, databaseUrl, slug);
          const ns = 'northstar.app:';
          assert.equal(
            (
              await world.invoke('legal_entity_create', {
                recordId: b,
                relations: {},
                values: {
                  [ns + 'field.legal_entity_code']: 'BNK',
                  [ns + 'field.legal_entity_name']: 'Second company',
                  [ns + 'field.legal_entity_is_default']: false,
                  [ns + 'field.legal_entity_status']:
                    ns + 'option.legal_entity_status_active',
                },
              })
            ).outcome,
            'succeeded',
          );
          const {
            tenant_id: tenant,
            environment_id: environment,
            release_id: released,
          } = (
            await admin.query<{
              tenant_id: string;
              environment_id: string;
              release_id: string;
            }>(
              'SELECT p.* FROM platform.active_release_pointers p JOIN platform.tenants t ON t.id=p.tenant_id WHERE t.slug=$1',
              [slug],
            )
          ).rows[0]!;
          await admin.query(
            "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
            [tenant, environment, randomUUID()],
          );
          await seedBusinessCalendar(admin, {
            tenantId: tenant,
            timeZone: 'UTC',
            boundary: '00:00',
          });

          // Policy: a clerk of each company, and a journal reader of company A.
          const [clerkA, clerkB, readerA, clerkA2] = [
            randomUUID(),
            randomUUID(),
            randomUUID(),
            randomUUID(),
          ];
          const grant = async (
            principal: string,
            company: string,
            pairs: [string, string][],
          ) => {
            const role = randomUUID();
            await admin.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
              [tenant, environment, role, 'bank_' + role.slice(0, 8)],
            );
            for (const [permission, resource] of pairs)
              await admin.query(
                'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                [
                  tenant,
                  environment,
                  role,
                  'northstar.ledger:permission.' + permission,
                  'northstar.ledger:capability.' + resource,
                ],
              );
            await admin.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
              [tenant, environment, principal, role, company],
            );
          };
          const clerk: [string, string][] = [
            ['journal_read', 'journal'],
            ['books_configure', 'books'],
            ['bank_import', 'bank_statements'],
            ['bank_match', 'bank_statements'],
          ];
          await grant(clerkA, COMPANY, clerk);
          await grant(clerkB, b, clerk);
          await grant(readerA, COMPANY, [['journal_read', 'journal']]);
          await grant(clerkA2, COMPANY, clerk);

          // The same account ids in both companies.
          const [cash, revenue, expense] = [
            randomUUID(),
            randomUUID(),
            randomUUID(),
          ];
          for (const company of [COMPANY, b]) {
            await admin.query(
              'SELECT north_star_internal.ledger_provision_company($1)',
              [company],
            );
            await admin.query(
              "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
              [company],
            );
            for (const [id, code, kind] of [
              [cash, '1000', 'cash'],
              [revenue, '4000', 'revenue'],
              [expense, '5000', 'expense'],
            ] as const)
              await admin.query(
                'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
                [
                  company,
                  id,
                  code,
                  'northstar.ledger:role.' + kind,
                  'Account ' + code,
                ],
              );
          }
          let written = 0;
          const write = async (
            company: string,
            day: string,
            lines: object[],
            kind = 'manual',
            provenance?: object,
          ) => {
            written++;
            return (
              await admin.query<{ id: string }>(
                'SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL) AS id',
                [
                  released,
                  company,
                  kind,
                  JSON.stringify(
                    day.includes('T') ? { instant: day } : { civil: day },
                  ),
                  'CAD',
                  JSON.stringify(lines),
                  JSON.stringify(
                    provenance ?? {
                      operationReceiptId: randomUUID(),
                      entryOrdinal: 1,
                    },
                  ),
                ],
              )
            ).rows[0]!.id;
          };
          /** Money in: the cash debit is journal line 1. */
          const deposit = (company: string, day: string, amount: number) =>
            write(company, day, [
              { accountId: cash, side: 'D', amount },
              { accountId: revenue, side: 'C', amount },
            ]);
          const entries = async () =>
            Number(
              (
                await admin.query<{ n: string }>(
                  'SELECT count(*) AS n FROM platform.ledger_entries',
                )
              ).rows[0]!.n,
            );

          const scanned: string[] = [];
          const infected = new Set<string>();
          const scanner: DocumentScanner = {
            mode: 'demo',
            label: 'test scanner',
            policyVersion: 'bank-test/1',
            scan: async ({ digest }) => {
              scanned.push(digest);
              return { clean: !infected.has(digest), digest };
            },
          };
          const gateway = new PostgresBankStatementGateway(
            runtime,
            scannerPool,
            scanner,
          );
          const as = (principalId: string) =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId: tenant,
              environmentId: environment,
              principalId,
            })).enter({});
          const [a, bb, reader, a2] = [
            await as(clerkA),
            await as(clerkB),
            await as(readerA),
            await as(clerkA2),
          ];
          /** A runtime connection acting as `principal`, for direct definer calls. */
          const direct = async <T>(
            principal: string,
            work: (client: pg.PoolClient) => Promise<T>,
          ) => {
            const client = await runtime.connect();
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                [tenant, environment, principal],
              );
              return await work(client);
            } finally {
              client.release();
            }
          };
          const sha = (bytes: Buffer) =>
            createHash('sha256').update(bytes).digest('hex');
          const storedFor = async (digest: string) =>
            (
              await admin.query<{ bytes: string; statements: string }>(
                `SELECT (SELECT count(*) FROM platform.ledger_bank_file_bytes WHERE file_sha256=$1) AS bytes,
                        (SELECT count(*) FROM platform.ledger_bank_statements WHERE file_sha256=$1) AS statements`,
                [digest],
              )
            ).rows[0]!;
          const bankA = randomUUID(),
            bankB = randomUUID();
          const importA = (
            bytes: Buffer,
            who = a,
            company: string = COMPANY,
            bank = bankA,
          ) =>
            gateway.import(who, {
              company,
              bankAccountId: bank,
              bytes,
              mapping: MAPPING,
              currency: 'CAD',
            });
          const linesOf = async (
            statementId: string,
            who = a,
            company: string = COMPANY,
          ) => gateway.lines(who, company, { statementId });
          const before = await entries();

          await t.test(
            'the bank tables force row level security and grant the runtime nothing',
            async () => {
              const tables = (
                await admin.query<{
                  name: string;
                  forced: boolean;
                  runtime: boolean;
                }>(
                  `SELECT c.relname AS name, c.relrowsecurity AND c.relforcerowsecurity AS forced,
               has_table_privilege('north_star_runtime', c.oid, 'SELECT,INSERT,UPDATE,DELETE') AS runtime
             FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
             WHERE n.nspname='platform' AND c.relkind='r' AND c.relname LIKE 'ledger\\_bank\\_%' ORDER BY 1`,
                )
              ).rows;
              assert.equal(tables.length, 7);
              assert.ok(
                tables.every((r) => r.forced && !r.runtime),
                JSON.stringify(tables),
              );
            },
          );

          await t.test(
            'a bank account binds one active cash account of its company',
            async () => {
              await refused(
                gateway.putAccount(a, {
                  company: COMPANY,
                  bankAccountId: bankA,
                  accountCode: '4000',
                  currency: 'CAD',
                  label: 'Chequing',
                }),
                'bank.notCashAccount',
              );
              await gateway.putAccount(a, {
                company: COMPANY,
                bankAccountId: bankA,
                accountCode: '1000',
                currency: 'CAD',
                label: 'Chequing',
              });
              await gateway.putAccount(a, {
                company: COMPANY,
                bankAccountId: bankA,
                accountCode: '1000',
                currency: 'CAD',
                label: 'Chequing',
              });
              await refused(
                gateway.putAccount(a, {
                  company: COMPANY,
                  bankAccountId: bankA,
                  accountCode: '1000',
                  currency: 'CAD',
                  label: 'Other',
                }),
                'bank.accountBound',
              );
              await refused(
                gateway.putAccount(a, {
                  company: b,
                  bankAccountId: bankB,
                  accountCode: '1000',
                  currency: 'CAD',
                  label: 'B',
                }),
                'bank.unavailable',
              );
              await gateway.putAccount(bb, {
                company: b,
                bankAccountId: bankB,
                accountCode: '1000',
                currency: 'CAD',
                label: 'B',
              });
            },
          );

          await t.test(
            'an import keeps every line, same-day same-amount ones included, after a scan',
            async () => {
              const bytes = csv([
                ['2026-11-03', '105.00', 'D1'],
                ['2026-11-03', '105.00', 'D2'],
                ['2026-11-04', '-4.95', 'FEE'],
              ]);
              const result = await importA(bytes);
              assert.equal(result.lineCount, 3);
              assert.deepEqual(
                [result.periodFrom, result.periodTo],
                ['2026-11-03', '2026-11-04'],
              );
              const digest = createHash('sha256').update(bytes).digest('hex');
              assert.ok(scanned.includes(digest), 'the file was not scanned');
              const stored = (
                await admin.query(
                  'SELECT scanner_policy, original_bytes = $2 AS same FROM platform.ledger_bank_file_bytes WHERE file_sha256=$1',
                  [digest, bytes],
                )
              ).rows;
              assert.deepEqual(stored, [
                { scanner_policy: 'bank-test/1', same: true },
              ]);
              assert.deepEqual(
                (await linesOf(result.statementId)).map((l) => [
                  l.line_number,
                  l.posted_on,
                  l.amount,
                  l.match_state,
                ]),
                [
                  [1, '2026-11-03', '10500', 'unmatched'],
                  [2, '2026-11-03', '10500', 'unmatched'],
                  [3, '2026-11-04', '-495', 'unmatched'],
                ],
              );
            },
          );

          await t.test('the same file imported again is refused', async () => {
            const bytes = csv([['2026-11-09', '9.01', 'ONCE']]);
            const first = await importA(bytes);
            await assert.rejects(importA(bytes), (error: unknown) => {
              assert.ok(error instanceof BankStatementRefusal);
              assert.equal(error.code, 'bank.duplicateFile');
              assert.equal(error.detail, first.statementId);
              return true;
            });
          });

          await t.test(
            'two reservations of one file still store one statement',
            async () => {
              const bytes = csv([['2026-11-10', '9.02', 'RACE']]);
              const digest = createHash('sha256').update(bytes).digest('hex');
              const client = await runtime.connect();
              try {
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                  [tenant, environment, clerkA],
                );
                const files = [randomUUID(), randomUUID()];
                for (const file of files) {
                  await client.query(
                    'SELECT platform.ledger_bank_reserve($1,$2,$3,$4,$5,$6)',
                    [COMPANY, bankA, file, digest, 'csv', 'CAD'],
                  );
                  await scannerPool.query(
                    'SELECT platform.ledger_bank_store_scanned($1,$2,$3,$4,$5,$6,$7)',
                    [
                      tenant,
                      environment,
                      COMPANY,
                      file,
                      digest,
                      bytes,
                      'bank-test/1',
                    ],
                  );
                }
                const line = JSON.stringify([
                  {
                    lineNumber: 1,
                    postedOn: '2026-11-10',
                    amount: '902',
                    description: 'Line RACE',
                    reference: 'RACE',
                  },
                ]);
                const store = (file: string) =>
                  client.query(
                    "SELECT platform.ledger_bank_import($1,$2,$3,'test',$4,$5,NULL)",
                    [
                      COMPANY,
                      file,
                      randomUUID(),
                      JSON.stringify(MAPPING),
                      line,
                    ],
                  );
                await store(files[0]!);
                await assert.rejects(store(files[1]!), /bank\.duplicateFile/u);
              } finally {
                client.release();
              }
            },
          );

          await t.test(
            'an infected file is never stored or imported',
            async () => {
              const bytes = csv([['2026-10-02', '13.01', 'VIRUS']]);
              infected.add(sha(bytes));
              await refused(importA(bytes), 'bank.scanRefused');
              assert.deepEqual(await storedFor(sha(bytes)), {
                bytes: '0',
                statements: '0',
              });
            },
          );

          await t.test(
            'a reserved file is imported only after its bytes are scanned, and only by its reserver',
            async () => {
              const bytes = csv([['2026-10-03', '13.02', 'UNSCANNED']]);
              const digest = sha(bytes);
              const lines = JSON.stringify([
                {
                  lineNumber: 1,
                  postedOn: '2026-10-03',
                  amount: '1302',
                  description: 'Line UNSCANNED',
                  reference: 'UNSCANNED',
                },
              ]);
              const store = (client: pg.PoolClient, file: string) =>
                client.query(
                  "SELECT platform.ledger_bank_import($1,$2,$3,'test',$4,$5,NULL)",
                  [COMPANY, file, randomUUID(), JSON.stringify(MAPPING), lines],
                );
              const file = randomUUID();
              await direct(clerkA, async (client) => {
                await client.query(
                  'SELECT platform.ledger_bank_reserve($1,$2,$3,$4,$5,$6)',
                  [COMPANY, bankA, file, digest, 'csv', 'CAD'],
                );
                // No bytes row: the scanner never attested this file.
                await assert.rejects(
                  store(client, file),
                  /bank\.fileNotScanned/u,
                  'an unscanned file was imported',
                );
                // The runtime login cannot attest bytes itself.
                await assert.rejects(
                  client.query(
                    'SELECT platform.ledger_bank_store_scanned($1,$2,$3,$4,$5,$6,$7)',
                    [tenant, environment, COMPANY, file, digest, bytes, 'x'],
                  ),
                  /permission denied/u,
                );
              });
              await scannerPool.query(
                'SELECT platform.ledger_bank_store_scanned($1,$2,$3,$4,$5,$6,$7)',
                [
                  tenant,
                  environment,
                  COMPANY,
                  file,
                  digest,
                  bytes,
                  'bank-test/1',
                ],
              );
              // Another clerk of the same company cannot import this reservation.
              await direct(clerkA2, (client) =>
                assert.rejects(
                  store(client, file),
                  /bank\.fileNotScanned/u,
                  "another principal's reservation was imported",
                ),
              );
              assert.equal((await storedFor(digest)).statements, '0');
              await direct(clerkA, (client) => store(client, file));
              assert.equal((await storedFor(digest)).statements, '1');
            },
          );

          await t.test(
            "a file's currency is checked against the bank account, not the caller",
            async () => {
              await refused(
                gateway.import(a, {
                  company: COMPANY,
                  bankAccountId: bankA,
                  bytes: csv([['2026-10-04', '13.03', 'USDCSV']]),
                  mapping: MAPPING,
                  currency: 'USD',
                }),
                'bank.currencyMismatch',
              );
              const usd = Buffer.from(
                'OFXHEADER:100\r\nDATA:OFXSGML\r\n\r\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>USD<BANKTRANLIST>' +
                  '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261005<TRNAMT>-13.04<FITID>USDOFX<NAME>Fee</STMTTRN>' +
                  '</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>',
              );
              // The caller agreeing with the file does not make it the account's currency.
              await refused(
                gateway.import(a, {
                  company: COMPANY,
                  bankAccountId: bankA,
                  bytes: usd,
                  currency: 'USD',
                }),
                'bank.currencyMismatch',
              );
              assert.equal((await storedFor(sha(usd))).statements, '0');
            },
          );

          await t.test(
            'a line repeating one of an earlier statement is flagged, not dropped',
            async () => {
              const first = await importA(
                csv([
                  ['2026-11-12', '61.00', 'REP'],
                  ['2026-11-13', '62.00', 'X1'],
                ]),
              );
              const second = await importA(
                csv([
                  ['2026-11-13', '62.00', 'X1'],
                  ['2026-11-14', '63.00', 'X2'],
                ]),
              );
              assert.deepEqual(second.overlappingStatements, [
                first.statementId,
              ]);
              const lines = await linesOf(second.statementId);
              assert.equal(lines.length, 2, 'a repeated line was dropped');
              assert.deepEqual(
                lines.map((l) => [
                  l.line_number,
                  l.repeats_statement_id,
                  l.repeats_line_number,
                ]),
                [
                  [1, first.statementId, 2],
                  [2, null, null],
                ],
                'a repeated line was not flagged',
              );
              assert.equal(second.repeatedLines, 1);
            },
          );

          await t.test(
            "another company's statement lines are never listed",
            async () => {
              await gateway.import(bb, {
                company: b,
                bankAccountId: bankB,
                bytes: csv([['2026-11-16', '71.00', 'BONLY']]),
                mapping: MAPPING,
                currency: 'CAD',
              });
              const mine = await importA(
                csv([['2026-11-16', '72.00', 'AONLY']]),
              );
              const listed = await gateway.lines(a, COMPANY, {
                unmatchedOnly: true,
              });
              assert.ok(
                listed.some((l) => l.statement_id === mine.statementId),
              );
              assert.ok(
                !listed.some((l) => l.amount === '7100'),
                "another company's statement line was listed",
              );
              await refused(
                gateway.lines(a, b, { unmatchedOnly: true }),
                'bank.unavailable',
              );
            },
          );

          await t.test(
            "another company's journal lines are never offered",
            async () => {
              const mineEntry = await deposit(COMPANY, '2026-11-18', 8100);
              await deposit(b, '2026-11-18', 8100);
              const s = await importA(csv([['2026-11-18', '81.00', 'OFFER']]));
              const { candidates, suggestions } = await gateway.suggest(
                a,
                COMPANY,
                s.statementId,
                1,
              );
              assert.deepEqual(
                candidates.map((x) => x.entryId),
                [mineEntry],
                "another company's entry was offered",
              );
              assert.deepEqual(
                suggestions.map((x) => x.lines.map((l) => l.entryId)),
                [[mineEntry]],
              );
            },
          );

          await t.test(
            "a confirmation refuses another company's journal line",
            async () => {
              const theirs = await deposit(b, '2026-11-19', 8200);
              const s = await importA(csv([['2026-11-19', '82.00', 'CROSS']]));
              await refused(
                gateway.confirm(a, COMPANY, s.statementId, 1, [
                  { entryId: theirs, lineNumber: 1 },
                ]),
                'bank.invalidMatch',
              );
            },
          );

          await t.test(
            'importing and matching need their own grant in that company',
            async () => {
              await refused(
                importA(csv([['2026-11-20', '83.00', 'NOGRANT']]), reader),
                'bank.unavailable',
              );
              await refused(
                importA(csv([['2026-11-20', '84.00', 'OTHERCO']]), a, b, bankB),
                'bank.unavailable',
              );
              const entry = await deposit(COMPANY, '2026-11-20', 8500);
              const s = await importA(csv([['2026-11-20', '85.00', 'READER']]));
              await refused(
                gateway.confirm(reader, COMPANY, s.statementId, 1, [
                  { entryId: entry, lineNumber: 1 },
                ]),
                'bank.unavailable',
              );
              await refused(
                gateway.suggest(reader, COMPANY, s.statementId, 1),
                'bank.unavailable',
              );
              const match = await gateway.confirm(
                a,
                COMPANY,
                s.statementId,
                1,
                [{ entryId: entry, lineNumber: 1 }],
              );
              await refused(
                gateway.unmatch(reader, COMPANY, match, 'wrong'),
                'bank.unavailable',
              );
            },
          );

          await t.test(
            'one deposit matches several journal lines only at the exact sum',
            async () => {
              const e1 = await deposit(COMPANY, '2026-11-21', 10000);
              const e2 = await deposit(COMPANY, '2026-11-22', 20000);
              const s = await importA(
                csv([['2026-11-23', '300.00', 'DEPOSIT']]),
              );
              const { suggestions } = await gateway.suggest(
                a,
                COMPANY,
                s.statementId,
                1,
              );
              assert.deepEqual(
                suggestions.map((x) => x.lines.map((l) => l.entryId).sort()),
                [[e1, e2].sort()],
              );
              await refused(
                gateway.confirm(a, COMPANY, s.statementId, 1, [
                  { entryId: e1, lineNumber: 1 },
                ]),
                'bank.sumMismatch',
              );
              await refused(
                gateway.confirm(a, COMPANY, s.statementId, 1, [
                  { entryId: e1, lineNumber: 2 },
                  { entryId: e2, lineNumber: 1 },
                ]),
                'bank.invalidMatch',
              );
              await gateway.confirm(a, COMPANY, s.statementId, 1, [
                { entryId: e1, lineNumber: 1 },
                { entryId: e2, lineNumber: 1 },
              ]);
              assert.equal(
                (await linesOf(s.statementId))[0]!.match_state,
                'matched',
              );
            },
          );

          await t.test(
            'a journal line is in at most one live match',
            async () => {
              const entry = await deposit(COMPANY, '2026-11-24', 8600);
              const s = await importA(
                csv([
                  ['2026-11-24', '86.00', 'J1'],
                  ['2026-11-24', '86.00', 'J2'],
                ]),
              );
              await gateway.confirm(a, COMPANY, s.statementId, 1, [
                { entryId: entry, lineNumber: 1 },
              ]);
              await refused(
                gateway.confirm(a, COMPANY, s.statementId, 2, [
                  { entryId: entry, lineNumber: 1 },
                ]),
                'bank.alreadyMatched',
              );
              assert.ok(
                !(
                  await gateway.suggest(a, COMPANY, s.statementId, 2)
                ).candidates.some((x) => x.entryId === entry),
                'a matched journal line was offered again',
              );
            },
          );

          await t.test(
            'a statement line is in at most one live match, until a person ends it',
            async () => {
              const first = await deposit(COMPANY, '2026-11-25', 8700);
              const second = await deposit(COMPANY, '2026-11-25', 8700);
              const s = await importA(csv([['2026-11-25', '87.00', 'L1']]));
              const match = await gateway.confirm(
                a,
                COMPANY,
                s.statementId,
                1,
                [{ entryId: first, lineNumber: 1 }],
              );
              await refused(
                gateway.confirm(a, COMPANY, s.statementId, 1, [
                  { entryId: second, lineNumber: 1 },
                ]),
                'bank.alreadyMatched',
              );
              await refused(
                gateway.unmatch(a, COMPANY, match, ' '),
                'bank.reasonRequired',
              );
              await gateway.unmatch(a, COMPANY, match, 'wrong deposit');
              await refused(
                gateway.unmatch(a, COMPANY, match, 'again'),
                'bank.matchNotFound',
              );
              assert.equal(
                (await linesOf(s.statementId))[0]!.match_state,
                'unmatched',
              );
              await gateway.confirm(a, COMPANY, s.statementId, 1, [
                { entryId: second, lineNumber: 1 },
              ]);
              const kept = (
                await admin.query(
                  'SELECT end_reason FROM platform.ledger_bank_matches WHERE match_id=$1',
                  [match],
                )
              ).rows;
              assert.deepEqual(kept, [{ end_reason: 'wrong deposit' }]);
            },
          );

          await t.test(
            'a matched source posted again shows the match as changed',
            async () => {
              const source = {
                sourceTypeId: 'example.sales:entity.receipt',
                recordId: randomUUID(),
                sourceLineSetVersion: 1,
                ruleId: 'example.sales:posting.issued',
                ruleVersion: 1,
              };
              const role = (name: string) => 'northstar.ledger:role.' + name;
              const posted = await write(
                COMPANY,
                '2026-11-26T12:00:00Z',
                [
                  {
                    accountId: cash,
                    roleId: role('cash'),
                    side: 'D',
                    amount: 8800,
                  },
                  {
                    accountId: revenue,
                    roleId: role('revenue'),
                    side: 'C',
                    amount: 8800,
                  },
                ],
                'posting',
                { ...source, sourceHeaderRevision: 1 },
              );
              const s = await importA(csv([['2026-11-26', '88.00', 'VOID']]));
              await gateway.confirm(a, COMPANY, s.statementId, 1, [
                { entryId: posted, lineNumber: 1 },
              ]);
              assert.equal(
                (await linesOf(s.statementId))[0]!.match_state,
                'matched',
              );
              await write(
                COMPANY,
                '2026-11-27T12:00:00Z',
                [
                  {
                    accountId: revenue,
                    roleId: role('revenue'),
                    side: 'D',
                    amount: 8800,
                  },
                  {
                    accountId: cash,
                    roleId: role('cash'),
                    side: 'C',
                    amount: 8800,
                  },
                ],
                'posting',
                { ...source, sourceHeaderRevision: 2 },
              );
              assert.equal(
                (await linesOf(s.statementId))[0]!.match_state,
                'sourceChanged',
              );
            },
          );

          await t.test(
            'an OFX statement imports with its closing balance; a foreign currency is refused',
            async () => {
              const ofx = (currency: string, fitid: string) =>
                Buffer.from(
                  `OFXHEADER:100\r\nDATA:OFXSGML\r\n\r\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>${currency}<BANKTRANLIST>` +
                    `<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261128<TRNAMT>-12.34<FITID>${fitid}<NAME>Fee</STMTTRN>` +
                    '</BANKTRANLIST><LEDGERBAL><BALAMT>500.00<DTASOF>20261130</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>',
                );
              await refused(importA(ofx('USD', 'F0')), 'bank.currencyMismatch');
              const s = await importA(ofx('CAD', 'F1'));
              const listed = (await gateway.statements(a, COMPANY, bankA)).find(
                (x) => x.statement_id === s.statementId,
              );
              assert.ok(listed);
              const closing = (
                await admin.query(
                  'SELECT closing_balance::text, closing_on::text FROM platform.ledger_bank_statements WHERE statement_id=$1',
                  [s.statementId],
                )
              ).rows;
              assert.deepEqual(closing, [
                { closing_balance: '50000', closing_on: '2026-11-30' },
              ]);
              assert.deepEqual(
                (await linesOf(s.statementId)).map((l) => l.amount),
                ['-1234'],
              );
            },
          );

          await t.test(
            'a statement with a live match cannot be withdrawn; once unmatched it can',
            async () => {
              const entry = await deposit(COMPANY, '2026-10-10', 9100);
              const s = await importA(
                csv([
                  ['2026-10-10', '91.00', 'W1'],
                  ['2026-10-11', '92.00', 'W2'],
                ]),
              );
              const match = await gateway.confirm(
                a,
                COMPANY,
                s.statementId,
                1,
                [{ entryId: entry, lineNumber: 1 }],
              );
              await refused(
                gateway.withdraw(a, COMPANY, s.statementId, 'wrong mapping'),
                'bank.statementMatched',
              );
              await refused(
                gateway.withdraw(reader, COMPANY, s.statementId, 'no grant'),
                'bank.unavailable',
              );
              await refused(
                gateway.withdraw(bb, b, s.statementId, 'other company'),
                'bank.unavailable',
              );
              await gateway.unmatch(a, COMPANY, match, 'statement is wrong');
              await refused(
                gateway.withdraw(a, COMPANY, s.statementId, ' '),
                'bank.reasonRequired',
              );
              await gateway.withdraw(
                a,
                COMPANY,
                s.statementId,
                'wrong mapping',
              );
              await refused(
                gateway.withdraw(a, COMPANY, s.statementId, 'again'),
                'bank.statementWithdrawn',
              );
              const row = (
                await admin.query<{
                  by: string;
                  stamped: boolean;
                  reason: string;
                  lines: string;
                }>(
                  `SELECT withdrawn_by AS by, withdrawn_at IS NOT NULL AS stamped, withdraw_reason AS reason,
                     (SELECT count(*) FROM platform.ledger_bank_statement_lines l WHERE l.statement_id=s.statement_id) AS lines
                   FROM platform.ledger_bank_statements s WHERE statement_id=$1`,
                  [s.statementId],
                )
              ).rows;
              assert.deepEqual(row, [
                {
                  by: clerkA,
                  stamped: true,
                  reason: 'wrong mapping',
                  lines: '2',
                },
              ]);
              assert.deepEqual(
                (await linesOf(s.statementId)).map((l) => l.match_state),
                ['withdrawn', 'withdrawn'],
              );
            },
          );

          await t.test(
            'a withdrawn statement leaves matching, the unmatched list and the duplicate checks',
            async () => {
              const bytes = csv([
                ['2026-10-14', '93.00', 'WD1'],
                ['2026-10-15', '94.00', 'WD2'],
              ]);
              const first = await importA(bytes);
              const entry = await deposit(COMPANY, '2026-10-14', 9300);
              await gateway.withdraw(
                a,
                COMPANY,
                first.statementId,
                'dates read as MM/DD',
              );
              assert.ok(
                !(
                  await gateway.lines(a, COMPANY, { unmatchedOnly: true })
                ).some((l) => l.statement_id === first.statementId),
                'a withdrawn line is still listed unmatched',
              );
              await refused(
                gateway.suggest(a, COMPANY, first.statementId, 1),
                'bank.statementWithdrawn',
              );
              await refused(
                gateway.confirm(a, COMPANY, first.statementId, 1, [
                  { entryId: entry, lineNumber: 1 },
                ]),
                'bank.statementWithdrawn',
              );
              // The corrected file (here the same bytes) imports again, unflagged.
              const again = await importA(bytes);
              assert.equal(
                again.repeatedLines,
                0,
                'a line of a withdrawn statement flagged a repeat',
              );
              assert.deepEqual(again.overlappingStatements, []);
              const listed = await gateway.statements(a, COMPANY, bankA);
              const old = listed.find(
                (x) => x.statement_id === first.statementId,
              );
              assert.ok(old?.withdrawn_at && old.unmatched_count === '0');
              assert.ok(
                !listed
                  .find((x) => x.statement_id === again.statementId)!
                  .overlapping_statements.includes(first.statementId),
              );
              await gateway.confirm(a, COMPANY, again.statementId, 1, [
                { entryId: entry, lineNumber: 1 },
              ]);
            },
          );

          await t.test(
            'statements and lines are immutable; a match changes only by its end',
            async () => {
              await assert.rejects(
                admin.query(
                  'UPDATE platform.ledger_bank_statements SET line_count=line_count+1',
                ),
                /bank\.statementImmutable/u,
              );
              await assert.rejects(
                admin.query(
                  "UPDATE platform.ledger_bank_statements SET withdraw_reason='changed' WHERE withdrawn_at IS NOT NULL",
                ),
                /bank\.statementImmutable/u,
              );
              await assert.rejects(
                admin.query(
                  'UPDATE platform.ledger_bank_statement_lines SET amount=amount+1',
                ),
                /ledger\.appendOnly/u,
              );
              await assert.rejects(
                admin.query('DELETE FROM platform.ledger_bank_statements'),
                /ledger\.appendOnly/u,
              );
              await assert.rejects(
                admin.query(
                  'UPDATE platform.ledger_bank_matches SET confirmed_by=gen_random_uuid()',
                ),
                /bank\.matchImmutable/u,
              );
              await assert.rejects(
                admin.query('DELETE FROM platform.ledger_bank_match_lines'),
                /bank\.matchImmutable/u,
              );
            },
          );

          await t.test(
            'nothing in the bank flow writes the journal',
            async () => {
              // Only the entries the subtests wrote themselves; the bank flow wrote none.
              assert.equal(await entries(), before + written);
            },
          );
        } finally {
          admin.release();
          await runtime.end();
          await scannerPool.end();
          await app.close();
        }
      },
    );
  },
);
