// postgres-suite: postgres-329 (estimate 131 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { supplierTaxes } from '../helpers/supplier-tax-world.js';

// INTERCOMPANY-1 (migration 0185), with INTERCOMPANY-2 (0189). Three companies
// share ONE tenant and environment: live legal-entity records of the composed
// application's released master, because the engine now refuses a company
// that is not live. The three internal definers stay granted to no one (the
// gateway path through their applies is ledger-intercompany-gateway.test.ts),
// so they are called as the owner with a trusted principal and a receipt, as
// the journal-core test calls the writer; the consolidated read is called as
// north_star_runtime under the pinned release and policy epoch. Permission
// comes from live policy memberships, scoped to one company or unscoped.

const role = (name: string) => `northstar.ledger:role.${name}`;
const JOURNAL = 'northstar.ledger:capability.journal';
const BOOKS = 'northstar.ledger:capability.books';
const INTERCOMPANY = 'northstar.ledger:permission.intercompany_post';
const READ = 'northstar.ledger:permission.journal_read';
const CONFIGURE = 'northstar.ledger:permission.books_configure';

interface Company {
  id: string;
  cash: string;
  expense: string;
  revenue: string;
  dueFrom: string;
  dueTo: string;
  spareAsset: string;
}
interface Row {
  row_kind: string;
  company_id: string;
  counterparty_company_id: string | null;
  account_id: string | null;
  debit: string;
  credit: string;
}

test('ledger intercompany', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres(
    'ledger-intercompany',
    async ({ pool, connection }) => {
      const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
      const slug = 'ledger-intercompany';
      const app = await startComposedApplication({
        databaseUrl,
        port: 0,
        tenantSlug: slug,
      });
      const world = worldOver(app.runtime, slug, databaseUrl, slug);
      const runtime = new pg.Pool({
        ...connection,
        user: 'north_star_runtime',
        max: 1,
      });
      const admin = await pool.connect();
      const sessions: PoolClient[] = [admin];
      try {
        const pin = (
          await admin.query<{
            tenant: string;
            environment: string;
            release: string;
            fence: string;
          }>(
            `SELECT p.tenant_id AS tenant, p.environment_id AS environment, p.release_id AS release, p.fence::text AS fence
             FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id WHERE tn.slug = $1`,
            [slug],
          )
        ).rows[0]!;
        const { tenant, environment } = pin;
        const RELEASE = pin.release;
        const epoch = async () =>
          (
            await admin.query<{ v: string }>(
              `SELECT 'northstar.current-policy/' || coalesce((SELECT policy_version::text
               FROM platform.current_policy_epochs WHERE (tenant_id, environment_id) = ($1,$2)), '0') AS v`,
              [tenant, environment],
            )
          ).rows[0]!.v;
        await admin.query(
          "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
          [tenant, environment],
        );
        const master = (
          await admin.query<{ tableName: string }>(
            `SELECT v->>'physicalTableName' AS "tableName"
             FROM platform.tenant_release_projection_links projection
             JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
             JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
             CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
             WHERE (projection.tenant_id, projection.environment_id, projection.release_id) = ($1,$2,$3)
               AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
               AND v ? 'legalEntityMaster'`,
            [tenant, environment, RELEASE],
          )
        ).rows[0]!.tableName;
        let codes = 0;

        const company = async (): Promise<Company> => {
          const id = randomUUID();
          codes += 1;
          const made = await world.invoke('legal_entity_create', {
            recordId: id,
            relations: {},
            values: {
              'northstar.app:field.legal_entity_name': `IC company ${codes}`,
              'northstar.app:field.legal_entity_code': `IC${codes}`,
              'northstar.app:field.legal_entity_is_default': false,
              'northstar.app:field.legal_entity_status':
                'northstar.app:option.legal_entity_status_active',
            },
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          const c: Company = {
            id,
            cash: randomUUID(),
            expense: randomUUID(),
            revenue: randomUUID(),
            dueFrom: randomUUID(),
            dueTo: randomUUID(),
            spareAsset: randomUUID(),
          };
          await admin.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [c.id],
          );
          await admin.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
            [c.id],
          );
          for (const [account, code, kind] of [
            [c.cash, '1000', 'cash'],
            [c.dueFrom, '1910', 'other_current_asset'],
            [c.spareAsset, '1920', 'other_current_asset'],
            [c.dueTo, '2510', 'other_current_liability'],
            [c.revenue, '4000', 'revenue'],
            [c.expense, '6000', 'expense'],
          ] as const)
            await admin.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [c.id, account, code, role(kind), `Account ${code}`],
            );
          return c;
        };
        const a = await company(),
          b = await company(),
          c = await company();
        // Ordered so that A < B by ID: the write order is part of what is tested.
        const [lo, hi] = [a, b].sort((x, y) => (x.id < y.id ? -1 : 1)) as [
          Company,
          Company,
        ];

        const policyRole = async (
          grants: readonly (readonly [string, string])[],
        ) => {
          const id = randomUUID();
          await admin.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
            [tenant, environment, id, `ic_${id.slice(0, 8)}`],
          );
          for (const [permission, resource] of grants)
            await admin.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
              [tenant, environment, id, permission, resource],
            );
          return id;
        };
        const member = (
          principal: string,
          policy: string,
          legalEntity: string | null,
        ) =>
          admin.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
            [tenant, environment, principal, policy, legalEntity],
          );
        const accountant = await policyRole([
          [INTERCOMPANY, JOURNAL],
          [READ, JOURNAL],
          [CONFIGURE, BOOKS],
        ]);
        const reading = await policyRole([[READ, JOURNAL]]);
        const owner = randomUUID(), // unscoped: every company
          onlyA = randomUUID(), // intercompany_post and read in A only
          readerA = randomUUID(); // reads A only
        await member(owner, accountant, null);
        await member(onlyA, accountant, a.id);
        await member(readerA, reading, a.id);

        /** Runs `sql` as the owner role with `who` as the trusted principal. */
        const as = async <T extends pg.QueryResultRow>(
          who: string,
          sql: string,
          params: unknown[],
        ) => {
          await admin.query(
            "SELECT set_config('north_star.principal_id',$1,false)",
            [who],
          );
          try {
            return await admin.query<T>(sql, params);
          } finally {
            // Inside an aborted transaction this fails; its ROLLBACK resets it.
            await admin
              .query("SELECT set_config('north_star.principal_id','',false)")
              .catch(() => undefined);
          }
        };
        const settled = (pending: Promise<unknown>) =>
          pending.then(
            () => 'admitted',
            (error: unknown) => String((error as Error).message),
          );
        /** `work` in a transaction that is always rolled back. */
        const rolledBack = async (work: () => Promise<unknown>) => {
          await admin.query('BEGIN');
          try {
            return await settled(work());
          } finally {
            await admin.query('ROLLBACK');
          }
        };
        const designate = (
          who: string,
          x: Company,
          y: Company,
          dueFrom = x.dueFrom,
          dueTo = x.dueTo,
        ) =>
          as(
            who,
            'SELECT north_star_internal.ledger_intercompany_designate($1,$2,$3,$4,$5)',
            [x.id, y.id, dueFrom, dueTo, randomUUID()],
          );
        const input = (
          from: Company,
          to: Company,
          amount = 12_345,
          date = '2026-02-10',
        ) => ({
          fromCompany: from.id,
          toCompany: to.id,
          currency: 'CAD',
          amount,
          date,
          fromAccount: from.cash,
          toAccount: to.expense,
        });
        const post = (who: string, body: object, key: string = randomUUID()) =>
          as<{
            r: {
              transactionId: string;
              fromEntryId: string;
              toEntryId: string;
              replayed: boolean;
            };
          }>(
            who,
            'SELECT north_star_internal.ledger_intercompany_post($1,$2,$3,$4) AS r',
            [RELEASE, key, JSON.stringify(body), randomUUID()],
          ).then((q) => q.rows[0]!.r);
        const reverse = (
          who: string,
          transaction: string,
          date = '2026-03-05',
        ) =>
          as<{
            r: { fromEntryId: string; toEntryId: string; replayed: boolean };
          }>(
            who,
            'SELECT north_star_internal.ledger_intercompany_reverse($1,$2,$3,$4) AS r',
            [RELEASE, transaction, date, randomUUID()],
          ).then((q) => q.rows[0]!.r);
        const entries = async (x: Company) =>
          Number(
            (
              await admin.query<{ n: string }>(
                'SELECT count(*) AS n FROM platform.ledger_entries WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
                [tenant, environment, x.id],
              )
            ).rows[0]!.n,
          );
        /** Net debit-positive balance of one account over all months. */
        const net = async (x: Company, account: string) =>
          Number(
            (
              await admin.query<{ n: string }>(
                `SELECT coalesce(sum(debit_total - credit_total),0) AS n FROM platform.ledger_balances
                WHERE (tenant_id,environment_id,company_id,account_id)=($1,$2,$3,$4)`,
                [tenant, environment, x.id, account],
              )
            ).rows[0]!.n,
          );
        const lines = async (entry: string) =>
          (
            await admin.query<{
              company_id: string;
              account_id: string;
              side: string;
              amount: string;
            }>(
              `SELECT company_id, account_id, side, amount::text FROM platform.ledger_lines
              WHERE (tenant_id,environment_id,entry_id)=($1,$2,$3) ORDER BY line_number`,
              [tenant, environment, entry],
            )
          ).rows.map((l) => [
            l.company_id,
            l.account_id,
            l.side,
            Number(l.amount),
          ]);
        const consolidated = async (
          who: string,
          companies: string[],
          month = '2026-12-01',
        ) => {
          const client = await runtime.connect();
          try {
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
              [tenant, environment, who],
            );
            return (
              await client.query<Row>(
                'SELECT * FROM platform.ledger_read_consolidated_trial_balance($1::uuid[],$2,$3,$4,$5,$6)',
                [companies, 'CAD', month, RELEASE, pin.fence, await epoch()],
              )
            ).rows;
          } finally {
            client.release();
          }
        };
        const totals = (rows: Row[]) =>
          rows.reduce(
            (s, r) => [s[0]! + Number(r.debit), s[1]! + Number(r.credit)],
            [0, 0] as number[],
          );

        await t.test(
          'designation: kinds, one counterparty per account, and both companies in reach',
          async () => {
            assert.match(
              await settled(designate(owner, a, b, a.cash, a.dueTo)),
              /ledger\.intercompanyAccountKind/u,
              'a cash account was designated as due-from',
            );
            assert.match(
              await settled(designate(onlyA, a, b)),
              /ledger\.unavailable/u,
              'a person who cannot read company B designated a pair with B',
            );
            assert.match(
              await settled(designate(onlyA, b, a, b.dueFrom, b.dueTo)),
              /ledger\.unavailable/u,
              "a member of company A only configured company B's books",
            );
            await designate(owner, a, b);
            await designate(owner, b, a);
            assert.match(
              await settled(designate(owner, a, c, a.dueFrom, a.spareAsset)),
              /ledger\.intercompanyAccountKind|ledger\.intercompanyDesignated/u,
              'one account was designated for two counterparties',
            );
            assert.match(
              await settled(designate(owner, a, b, a.spareAsset, a.dueTo)),
              /ledger\.intercompanyDesignated/u,
              'a second designation replaced the first',
            );
          },
        );

        let posted = {
          transactionId: '',
          fromEntryId: '',
          toEntryId: '',
          replayed: false,
        };
        await t.test(
          'C1: one confirmed step posts a balanced entry in each company, linked both ways',
          async () => {
            const key = randomUUID();
            const before = [await entries(a), await entries(b)];
            posted = await post(owner, input(hi, lo), key);
            assert.deepEqual(
              [await entries(a), await entries(b)],
              [before[0]! + 1, before[1]! + 1],
              'C1 one side posted without the other',
            );
            assert.deepEqual(await lines(posted.fromEntryId), [
              [hi.id, hi.dueFrom, 'D', 12_345],
              [hi.id, hi.cash, 'C', 12_345],
            ]);
            assert.deepEqual(await lines(posted.toEntryId), [
              [lo.id, lo.expense, 'D', 12_345],
              [lo.id, lo.dueTo, 'C', 12_345],
            ]);
            const linked = await admin.query<{
              company_id: string;
              entry_id: string;
            }>(
              `SELECT company_id, entry_id FROM platform.ledger_entries WHERE (tenant_id,environment_id,operation_receipt_id)=($1,$2,$3)
             AND reason_code = 'intercompany.post' ORDER BY company_id`,
              [tenant, environment, posted.transactionId],
            );
            assert.deepEqual(
              linked.rows.map((r) => r.entry_id).sort(),
              [posted.fromEntryId, posted.toEntryId].sort(),
              'the two entries are not linked through the step',
            );
            // A retry returns the stored step and writes nothing.
            const again = await post(owner, input(hi, lo), key);
            assert.equal(again.transactionId, posted.transactionId);
            assert.equal(again.replayed, true);
            assert.deepEqual(
              [await entries(a), await entries(b)],
              [before[0]! + 1, before[1]! + 1],
              'a retry posted twice',
            );
            assert.match(
              await settled(post(owner, input(hi, lo, 99), key)),
              /ledger\.requestKeyReused/u,
              'a different amount replayed under the same request key',
            );
          },
        );

        await t.test(
          'C1: a refusal in either company leaves neither side posted',
          async () => {
            const before = [await entries(a), await entries(b)];
            await setClosedThroughAsOwner(
              admin,
              'UPDATE platform.ledger_companies SET closed_through = $3 WHERE (tenant_id,environment_id,company_id) = ($1,$2,$4)',
              [tenant, environment, '2026-02-28', hi.id],
            );
            try {
              // The lower company writes first; the higher one is closed.
              assert.match(
                await settled(post(owner, input(lo, hi))),
                /ledger\.closedBooks/u,
                'C1 the step was not refused whole by the closed company',
              );
              assert.match(
                await settled(post(owner, input(hi, lo))),
                /ledger\.closedBooks/u,
                'C1 the step was not refused whole by the closed company',
              );
            } finally {
              await setClosedThroughAsOwner(
                admin,
                'UPDATE platform.ledger_companies SET closed_through = NULL WHERE (tenant_id,environment_id,company_id) = ($1,$2,$3)',
                [tenant, environment, hi.id],
              );
            }
            assert.match(
              await settled(
                post(owner, { ...input(hi, lo), fromAccount: hi.dueTo }),
              ),
              /ledger\.intercompanyOffsetRefused/u,
              'a designated account was used as the offset',
            );
            assert.match(
              await settled(post(owner, input(a, c))),
              /ledger\.intercompanyNotDesignated/u,
              'an undesignated pair posted',
            );
            assert.deepEqual(
              [await entries(a), await entries(b)],
              before,
              'C1 one side posted without the other',
            );
          },
        );

        await t.test(
          'C3: a member of only one company cannot create the pair',
          async () => {
            const before = [await entries(a), await entries(b)];
            assert.match(
              await rolledBack(() => post(onlyA, input(a, b))),
              /ledger\.unavailable/u,
              'C3 a member of only company A posted into company B',
            );
            assert.match(
              await rolledBack(() => post(onlyA, input(b, a))),
              /ledger\.unavailable/u,
              'C3 a member of only company A posted from company B',
            );
            assert.match(
              await rolledBack(() => reverse(onlyA, posted.transactionId)),
              /ledger\.unavailable/u,
              'C3 a member of only one company reversed the pair',
            );
            assert.deepEqual(
              [await entries(a), await entries(b)],
              before,
              'C3 a refused step wrote an entry',
            );
          },
        );

        await t.test(
          'C2: consolidation eliminates matched balances and shows an unmatched difference',
          async () => {
            const matched = await consolidated(owner, [a.id, b.id]);
            const [debits, credits] = totals(matched);
            assert.equal(
              debits,
              credits,
              'the consolidated trial balance does not balance',
            );
            assert.equal(
              matched.filter((r) => r.row_kind === 'difference').length,
              0,
              'a matched pair left a difference',
            );
            const eliminations = matched.filter(
              (r) => r.row_kind === 'elimination',
            );
            assert.deepEqual(
              eliminations
                .map((r) => [r.account_id, Number(r.debit), Number(r.credit)])
                .sort(),
              [
                [hi.dueFrom, 0, 12_345],
                [lo.dueTo, 12_345, 0],
              ].sort(),
            );
            // Only A selected: B is outside the group and nothing is eliminated.
            assert.equal(
              (await consolidated(owner, [a.id])).filter(
                (r) => r.row_kind !== 'account',
              ).length,
              0,
            );
            // An entry on a designated account outside an intercompany step: the
            // two sides no longer match and the remainder is its own line.
            // On the lower company, so the line's direction (lo owed, hi
            // owing) is also the pair's sorted order: the per-direction
            // claim has its own test below.
            await as(
              owner,
              'SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL)',
              [
                RELEASE,
                lo.id,
                'manual',
                JSON.stringify({ civil: '2026-02-12' }),
                'CAD',
                JSON.stringify([
                  { accountId: lo.dueFrom, side: 'D', amount: 700 },
                  { accountId: lo.revenue, side: 'C', amount: 700 },
                ]),
                JSON.stringify({
                  operationReceiptId: randomUUID(),
                  entryOrdinal: 1,
                }),
              ],
            );
            const unmatched = await consolidated(owner, [a.id, b.id]);
            const difference = unmatched.filter(
              (r) => r.row_kind === 'difference',
            );
            assert.deepEqual(
              difference.map((r) => [
                r.company_id,
                r.counterparty_company_id,
                Number(r.debit),
                Number(r.credit),
              ]),
              // Per direction: the lower company is owed (its due-from).
              [[lo.id, hi.id, 700, 0]],
              'C2 elimination hid an unmatched intercompany difference',
            );
            const [d2, c2] = totals(unmatched);
            assert.equal(
              d2,
              c2,
              'the consolidated trial balance does not balance',
            );
            // After elimination no designated account keeps a balance.
            for (const account of [a.dueFrom, a.dueTo, b.dueFrom, b.dueTo]) {
              const sum = unmatched
                .filter((r) => r.account_id === account)
                .reduce((s, r) => s + Number(r.debit) - Number(r.credit), 0);
              assert.equal(
                sum,
                0,
                `designated account ${account} kept a consolidated balance`,
              );
            }
          },
        );

        await t.test(
          'C4: consolidation refuses a company the reader cannot read',
          async () => {
            assert.ok(
              (await consolidated(readerA, [a.id])).length > 0,
              'a reader of A could not read A',
            );
            assert.match(
              await settled(consolidated(readerA, [a.id, b.id])),
              /ledger\.readUnavailable/u,
              'C4 consolidation included a company the reader cannot read',
            );
            assert.match(
              await settled(consolidated(readerA, [a.id, a.id])),
              /ledger\.invalidOperation/u,
            );
            assert.match(
              await settled(consolidated(readerA, [a.id], '2026-12-15')),
              /ledger\.invalidOperation/u,
            );
          },
        );

        await t.test(
          'C1: a reversal mirrors both sides together or not at all, once',
          async () => {
            const before = [await entries(a), await entries(b)];
            await setClosedThroughAsOwner(
              admin,
              'UPDATE platform.ledger_companies SET closed_through = $3 WHERE (tenant_id,environment_id,company_id) = ($1,$2,$4)',
              [tenant, environment, '2026-03-31', lo.id],
            );
            try {
              assert.match(
                await settled(reverse(owner, posted.transactionId)),
                /ledger\.closedBooks/u,
                'C1 the reversal was not refused whole by the closed company',
              );
            } finally {
              await setClosedThroughAsOwner(
                admin,
                'UPDATE platform.ledger_companies SET closed_through = NULL WHERE (tenant_id,environment_id,company_id) = ($1,$2,$3)',
                [tenant, environment, lo.id],
              );
            }
            assert.deepEqual(
              [await entries(a), await entries(b)],
              before,
              'C1 one side reversed without the other',
            );
            assert.match(
              await settled(reverse(owner, posted.transactionId, '2026-02-09')),
              /ledger\.reversalBeforeOriginal/u,
              'a step was reversed on a day before it was posted',
            );
            const reversed = await reverse(owner, posted.transactionId);
            assert.deepEqual(await lines(reversed.fromEntryId), [
              [hi.id, hi.dueFrom, 'C', 12_345],
              [hi.id, hi.cash, 'D', 12_345],
            ]);
            assert.deepEqual(await lines(reversed.toEntryId), [
              [lo.id, lo.expense, 'C', 12_345],
              [lo.id, lo.dueTo, 'D', 12_345],
            ]);
            assert.deepEqual(
              [await entries(a), await entries(b)],
              [before[0]! + 1, before[1]! + 1],
            );
            assert.equal(await net(hi, hi.cash), 0);
            assert.equal(await net(lo, lo.dueTo), 0);
            const again = await reverse(owner, posted.transactionId);
            assert.equal(again.replayed, true);
            assert.equal(again.fromEntryId, reversed.fromEntryId);
            assert.deepEqual(
              [await entries(a), await entries(b)],
              [before[0]! + 1, before[1]! + 1],
              'a reversal posted twice',
            );
          },
        );

        const d = await company();
        const stray = (
          x: Company,
          account: string,
          side: 'D' | 'C',
          amount: number,
        ) =>
          as(
            owner,
            'SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL)',
            [
              RELEASE,
              x.id,
              'manual',
              JSON.stringify({ civil: '2026-02-12' }),
              'CAD',
              JSON.stringify([
                { accountId: account, side, amount },
                {
                  accountId: side === 'D' ? x.revenue : x.expense,
                  side: side === 'D' ? 'C' : 'D',
                  amount,
                },
              ]),
              JSON.stringify({
                operationReceiptId: randomUUID(),
                entryOrdinal: 1,
              }),
            ],
          );

        await t.test(
          'R4 per direction: opposite mismatches between two companies never net to zero',
          async () => {
            await designate(owner, c, d);
            await designate(owner, d, c);
            // C says D owes it 150, D says it owes C 100; D says C owes it 20,
            // C says it owes D 70. The four net to zero across the pair.
            await stray(c, c.dueFrom, 'D', 15_000);
            await stray(d, d.dueTo, 'C', 10_000);
            await stray(d, d.dueFrom, 'D', 2_000);
            await stray(c, c.dueTo, 'C', 7_000);
            const rows = await consolidated(owner, [c.id, d.id]);
            assert.deepEqual(
              rows
                .filter((r) => r.row_kind === 'difference')
                .map((r) => [
                  r.company_id,
                  r.counterparty_company_id,
                  Number(r.debit),
                  Number(r.credit),
                ])
                .sort(),
              [
                [c.id, d.id, 5_000, 0],
                [d.id, c.id, 0, 5_000],
              ].sort(),
              'R4 offsetting mismatches netted to zero across the pair',
            );
            const [debits, credits] = totals(rows);
            assert.equal(
              debits,
              credits,
              'the consolidated trial balance does not balance',
            );
          },
        );

        await t.test(
          'liveness: an archived company, a stale release or a stale policy epoch refuses',
          async () => {
            const runtimeRead = async (fence: string, version: string) => {
              const client = await runtime.connect();
              try {
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                  [tenant, environment, owner],
                );
                return await settled(
                  client.query(
                    'SELECT * FROM platform.ledger_read_consolidated_trial_balance($1::uuid[],$2,$3,$4,$5,$6)',
                    [
                      [c.id, d.id],
                      'CAD',
                      '2026-12-01',
                      RELEASE,
                      fence,
                      version,
                    ],
                  ),
                );
              } finally {
                client.release();
              }
            };
            assert.equal(
              await runtimeRead(pin.fence, await epoch()),
              'admitted',
            );
            assert.match(
              await runtimeRead(String(Number(pin.fence) + 1), await epoch()),
              /ledger\.readUnavailable/u,
              'the consolidated read admitted a release that is not the pinned active one',
            );
            assert.match(
              await runtimeRead(pin.fence, 'northstar.current-policy/999999'),
              /ledger\.readUnavailable/u,
              'the consolidated read admitted a stale policy epoch',
            );
            await admin.query(
              `UPDATE north_star_module.${JSON.stringify(master)} SET archived_at = clock_timestamp()
               WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
              [tenant, environment, d.id],
            );
            assert.match(
              await runtimeRead(pin.fence, await epoch()),
              /ledger\.readUnavailable/u,
              'the consolidated read included an archived company',
            );
            const before = [await entries(c), await entries(d)];
            assert.match(
              await rolledBack(() => post(owner, input(c, d))),
              /ledger\.unavailable/u,
              'a step posted into an archived company',
            );
            assert.match(
              await rolledBack(() => post(owner, input(d, c))),
              /ledger\.unavailable/u,
              'a step posted from an archived company',
            );
            assert.deepEqual([await entries(c), await entries(d)], before);
          },
        );

        await t.test(
          'the runtime role reaches only the applies, the preview and the read; never the internal definers or the tables',
          async () => {
            const { rows } = await admin.query<{
              routine: string;
              runtime: boolean;
            }>(
              `SELECT p.oid::regprocedure::text AS routine, has_function_privilege('north_star_runtime', p.oid, 'EXECUTE') AS runtime
             FROM pg_proc p WHERE p.proname LIKE 'ledger%intercompany%' OR p.proname = 'ledger_read_consolidated_trial_balance'
             ORDER BY 1`,
            );
            assert.deepEqual(
              rows.filter((r) => r.runtime).map((r) => r.routine),
              [
                'platform.ledger_apply_intercompany_designate(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                'platform.ledger_apply_intercompany_post(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                'platform.ledger_apply_intercompany_reverse(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                'platform.ledger_intercompany_review(uuid,bigint,text,uuid,jsonb)',
                // BOOKS-EASE-1: a read; it asks for the right in both companies.
                'platform.ledger_intercompany_steps(uuid,uuid,bigint)',
                'platform.ledger_read_consolidated_trial_balance(uuid[],text,date,uuid,bigint,text)',
              ],
            );
            const tables = await admin.query<{ name: string; any: boolean }>(
              `SELECT c.relname AS name, has_table_privilege('north_star_runtime', c.oid, 'SELECT,INSERT,UPDATE,DELETE') AS any
               FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'platform' AND c.relname LIKE 'ledger_intercompany_%'`,
            );
            assert.deepEqual(
              tables.rows.filter((r) => r.any).map((r) => r.name),
              [],
              'the runtime role holds a privilege on an intercompany table',
            );
            for (const table of [
              'ledger_intercompany_accounts',
              'ledger_intercompany_transactions',
              'ledger_intercompany_reversals',
            ])
              assert.match(
                await settled(admin.query(`DELETE FROM platform.${table}`)),
                /ledger\.intercompanyImmutable/u,
                `${table} accepted a delete`,
              );
          },
        );

        await t.test(
          'SALES-TAX-T7A: a tax account is refused; an older step on it is still reversed',
          async () => {
            const account = randomUUID();
            await admin.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
              [lo.id, account, '1300', role('tax_recoverable')],
            );
            const onTax = { ...input(hi, lo, 20_000), toAccount: account };
            const older = await post(owner, onTax);
            await supplierTaxes(pool, [tenant, environment, lo.id]);
            await admin.query(
              `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,account_id)
               VALUES ($1,$2,$3,$4,'tax-a',$5)`,
              [tenant, environment, lo.id, role('tax_recoverable'), account],
            );
            const before = await entries(lo);
            for (const step of [
              onTax,
              {
                ...input(lo, hi, 20_000),
                fromAccount: account,
              },
            ])
              assert.match(
                await settled(post(owner, step)),
                /ledger\.intercompanyTaxAccount/u,
                'a step between two companies booked a tax without its name',
              );
            assert.equal(await entries(lo), before);
            await post(owner, input(hi, lo));
            await reverse(owner, older.transactionId);
            assert.equal(await net(lo, account), 0);
          },
        );
      } finally {
        for (const s of sessions) s.release();
        await runtime.end();
        await app.close();
      }
    },
  );
});
