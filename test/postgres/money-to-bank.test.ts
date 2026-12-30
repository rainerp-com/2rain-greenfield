// postgres-suite: postgres-279 (estimate 103 s)
/**
 * MONEY-TO-BANK-1 at the service: what the deposit page offers (one company's
 * payments not banked, each once, beside the balance of undeposited funds)
 * and the cash account a person picks when a document posts to cash. The
 * documents are the tenant-named open-item fixture's; nothing is first party.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { depositChangedSentence } from '../../apps/web/src/surface-composition.js';
import { CashAccountChoiceNeeded } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  applicationFromFixture,
  openItemAuthored,
  RECEIPT,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

const ns = 'northstar.app:';
const role = (name: string) => `northstar.ledger:role.${name}`;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DAY = '2020-05-03';

/** The page's action, as its Task binds inputs to the ledger's arguments. */
const pageAction = (operation: string, args: readonly string[]) => ({
  steps: [
    {
      operation: { targetId: `${ns}operation.${operation}` },
      bindings: args.map((name) => ({
        path: ['arguments', name],
        value: { source: 'input', inputId: name },
      })),
    },
  ],
});
const DEPOSIT = pageAction('bookkeeping_bank_deposit', [
  'date',
  'bankAccountId',
  'receipts',
  'expectedTotal',
]);
const VOID = pageAction('bookkeeping_bank_deposit_void', [
  'depositId',
  'date',
  'reason',
]);

test('waiting payments are offered once and by company, and cash moves only through the picked account', async (t) => {
  await withEphemeralPostgres(
    'money-to-bank',
    async ({ connection: c, pool }) => {
      // The receipt type goes straight to a cash account.
      const fixture = openItemAuthored({ posting: true });
      const rule = (
        fixture.authored.openItemPostings as {
          openItemEntityId: string;
          counterRole: Record<string, unknown>;
        }[]
      ).find((posting) => posting.openItemEntityId === RECEIPT)!;
      rule.counterRole = {
        defaultRoleId: role('cash'),
        allowedRoleIds: [role('cash')],
      };
      const databaseUrl = `postgresql://${c.user}@${c.host}:${String(c.port)}/${c.database}`;
      const tenantSlug = 'money-to-bank';
      const runtime = await createComposedApplicationRuntime({
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        compiledApplication: applicationFromFixture(fixture),
        databaseUrl,
        tenantSlug,
        migrationsDirectory,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      });
      try {
        const world = worldOver(
          runtime,
          String(c.database),
          databaseUrl,
          tenantSlug,
        );
        const { tenantId, environmentId } = runtime.identity;
        const scope = [tenantId, environmentId];
        const other = randomUUID();
        const made = await world.invoke('legal_entity_create', {
          recordId: other,
          relations: {},
          values: {
            [`${ns}field.legal_entity_name`]: 'Second company',
            [`${ns}field.legal_entity_code`]: 'MTB2',
            [`${ns}field.legal_entity_is_default`]: false,
            [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
          },
        });
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));

        const accounts = new Map<string, string>();
        const owned = async <T>(
          work: (query: typeof pool.query) => Promise<T>,
        ) => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              scope,
            );
            const result = await work(
              client.query.bind(client) as typeof pool.query,
            );
            await client.query('COMMIT');
            return result;
          } catch (error) {
            await client.query('ROLLBACK');
            throw error;
          } finally {
            client.release();
          }
        };
        await owned(async (query) => {
          for (const company of [COMPANY, other]) {
            await query(
              'SELECT north_star_internal.ledger_provision_company($1)',
              [company],
            );
            await query(
              'SELECT north_star_internal.ledger_set_books_start($1,$2)',
              [company, '2020-01-01'],
            );
            for (const [code, kind] of [
              ['1000', 'cash'],
              ['1010', 'cash'],
              ['1050', 'undeposited_funds'],
              ['1100', 'receivable'],
              ['4000', 'revenue'],
            ] as const) {
              const id = randomUUID();
              accounts.set(`${company} ${code}`, id);
              await query(
                'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
                [company, id, code, role(kind), 'Account ' + code],
              );
            }
          }
        });
        const account = (code: string, company: string = COMPANY) =>
          accounts.get(`${company} ${code}`)!;
        const release = (
          await pool.query<{ id: string }>(
            'SELECT release_id AS id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
            scope,
          )
        ).rows[0]!.id;
        /** Dr undeposited funds, Cr revenue, through the one writer. */
        const write = (
          kind: 'posting' | 'manual',
          amount: number,
          company: string = COMPANY,
          currency = 'CAD',
        ) =>
          owned(async (query) => {
            const { rows } = await query<{ n: string }>(
              `WITH w AS (SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL) AS id) SELECT id::text AS n FROM w`,
              [
                release,
                company,
                kind,
                JSON.stringify({ civil: DAY }),
                currency,
                JSON.stringify(
                  (
                    [
                      ['1050', 'undeposited_funds', 'D'],
                      ['4000', 'revenue', 'C'],
                    ] as const
                  ).map(([code, name, side]) => ({
                    accountId: account(code, company),
                    roleId: role(name),
                    // Money taken out by hand is a negative amount here.
                    side: amount > 0 ? side : side === 'D' ? 'C' : 'D',
                    amount: Math.abs(amount),
                  })),
                ),
                JSON.stringify(
                  kind === 'posting'
                    ? {
                        sourceTypeId: `${ns}entity.test_receipt`,
                        recordId: randomUUID(),
                        sourceHeaderRevision: 1,
                        sourceLineSetVersion: 1,
                        ruleId: 'test.receipt',
                        ruleVersion: 1,
                        reasonCode: 'openItem.issue',
                      }
                    : {
                        operationReceiptId: randomUUID(),
                        entryOrdinal: 1,
                        reasonCode: 'test.manual',
                      },
                ),
              ],
            );
            return (
              await query<{ n: string }>(
                'SELECT entry_number::text AS n FROM platform.ledger_entries WHERE (tenant_id,environment_id,entry_id)=($1,$2,$3)',
                [...scope, rows[0]!.n],
              )
            ).rows[0]!.n;
          });
        const offered = (company: string = COMPANY) =>
          runtime.entry.run(manager, async (view) => {
            const found = await runtime.taskInputReview.offers(
              view,
              DEPOSIT,
              company,
            );
            assert.ok(found, 'the deposit page offers nothing');
            return {
              says: found.note,
              payments: found.inputs.receipts!.options.map((o) => o.value),
              banks: found.inputs.bankAccountId!.options.map((o) => o.label),
            };
          });
        const reviewed = (
          receipts: string,
          expectedTotal: string,
          bankAccountId = '1010',
        ) =>
          runtime.entry.run(manager, (view) =>
            runtime.taskInputReview.review(view, DEPOSIT, COMPANY, {
              date: DAY,
              receipts,
              expectedTotal,
              bankAccountId,
            }),
          );
        const undoOffered = () =>
          runtime.entry.run(manager, (view) =>
            runtime.taskInputReview.offers(view, VOID, COMPANY),
          );
        const undoReviewed = (depositId: string, company: string = COMPANY) =>
          runtime.entry.run(manager, (view) =>
            runtime.taskInputReview.review(view, VOID, company, {
              depositId,
              date: DAY,
              reason: 'Wrong slip',
            }),
          );
        /**
         * Runs `both` while the row the ledger's writer locks first is held,
         * and lets go only when two sessions wait for it: each has passed the
         * deposit's own checks by then, and neither has written.
         */
        const meet = async <T>(both: () => Promise<T>): Promise<T> => {
          const holder = await pool.connect();
          let running: Promise<T> | undefined;
          try {
            await holder.query('BEGIN');
            await holder.query(
              'SELECT FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) FOR UPDATE',
              [...scope, COMPANY],
            );
            running = both();
            for (let tries = 0; ; tries++) {
              const { rows } = await pool.query<{ waiting: number }>(
                "SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'",
              );
              if (rows[0]!.waiting === 2) break;
              assert.ok(tries < 200, 'the two deposits never met');
              await new Promise((resolve) => setTimeout(resolve, 50));
            }
          } finally {
            await holder.query('ROLLBACK');
            holder.release();
          }
          return running;
        };
        const same = 'Undeposited funds in the books is the same.';
        const companyTask = async (
          operation: string,
          args: Record<string, string>,
        ) => {
          const record = await runtime.entry.run(manager, (view) =>
            runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: ns + 'query.legal_entity_get',
              arguments: { recordId: COMPANY },
            }),
          );
          return world
            .invoke(operation, {
              recordId: COMPANY,
              expectedRevision: record.records[0]!.revision,
              arguments: args,
            })
            .then(
              (result) => result.outcome as string,
              (error: unknown) =>
                [error, (error as { cause?: unknown }).cause]
                  .map((one) => String((one as Error | undefined)?.message))
                  .join(' <- '),
            );
        };

        const first = await write('posting', 1000);
        const second = await write('posting', 2500);
        const theirs = await write('posting', 7700, other);

        // Plain blocks, in order: one's failure keeps no later test unrun.
        assert.deepEqual(
          await offered(),
          {
            says: `Waiting to be banked: 2 payments, CAD 35.00. ${same}`,
            payments: [first, second],
            banks: ['1000 Account 1000', '1010 Account 1010'],
          },
          "another company's payment is offered",
        );
        assert.deepEqual((await offered(other)).payments, [theirs]);

        // The review names what was picked and refuses what does not fit.
        const refusal = async (...given: Parameters<typeof reviewed>) => {
          const answer = await reviewed(...given);
          assert.equal(answer?.kind, 'refused');
          return (answer as { message: string }).message;
        };
        assert.match(
          await refusal(first, '35.00'),
          /add up to CAD 10\.00, not 35\.00/u,
        );
        assert.match(
          await refusal(`${first}, ${first}`, '20.00'),
          /named twice/u,
        );
        assert.match(await refusal('999999', '1.00'), /not a payment waiting/u);
        assert.match(
          await refusal(first, '10.00', '4000'),
          /no active cash account with code 4000/u,
        );
        const good = await reviewed(first, '10');
        assert.equal(good?.kind, 'reviewed');
        assert.equal(
          (good as { shown: Record<string, string> }).shown.bankAccountId,
          '1010 Account 1010',
        );

        // Banked: gone from the list, the rest still equals the books.
        const deposit = {
          date: DAY,
          bankAccountId: '1010',
          receipts: first,
          expectedTotal: '10.00',
        };
        assert.equal(
          await companyTask('bookkeeping_bank_deposit', deposit),
          'succeeded',
        );
        const left = await offered();
        assert.deepEqual(
          left.payments,
          [second],
          'a banked payment is still offered',
        );
        assert.equal(
          left.says,
          `Waiting to be banked: 1 payment, CAD 25.00. ${same}`,
        );
        assert.match(
          await companyTask('bookkeeping_bank_deposit', deposit),
          /bank\.receiptAlreadyDeposited/u,
        );

        // Money posted there by hand is no payment, and the page says so.
        await write('manual', 300);
        const uneven = await offered();
        assert.deepEqual(uneven.payments, [second]);
        assert.match(
          uneven.says,
          /Waiting to be banked: 1 payment, CAD 25\.00\. Undeposited funds in the books is CAD 28\.00: CAD 3\.00 different\./u,
          'a difference from the books is not said',
        );

        // One currency in one deposit.
        await useOtherCurrencies(pool, COMPANY, { USD: [[DAY, '1.35']] });
        const dollars = await write('posting', 500, COMPANY, 'USD');
        assert.match(
          await refusal(`${second}, ${dollars}`, '30.00'),
          /more than one currency/u,
        );

        // A document that posts to cash asks which of the two accounts.
        const party = randomUUID();
        const created = await world.invoke('custom_account_create', {
          recordId: party,
          values: { [`${ns}field.custom_account_name`]: 'Account' },
          relations: {},
        });
        assert.equal(created.outcome, 'succeeded');
        const recordId = randomUUID();
        const drafted = await world.invoke('custom_receipt_create', {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [`${ns}field.custom_receipt_name`]: 'Transfer',
            [`${ns}field.custom_receipt_currency`]: 'CAD',
            [`${ns}field.custom_receipt_document_date`]: DAY,
            [`${ns}field.custom_receipt_amount`]: '12',
          },
          relations: { [`${ns}relation.custom_receipt_account`]: party },
        });
        assert.equal(drafted.outcome, 'succeeded', JSON.stringify(drafted));
        const ISSUE = 'custom_receipt_action_issue';
        const prepare = (cashAccount?: string) =>
          runtime.entry.run(manager, (view) =>
            runtime.operationGateway.prepareIssueConfirmation(
              view,
              `${ns}operation.${ISSUE}`,
              recordId,
              COMPANY,
              undefined,
              cashAccount,
            ),
          );
        const asked = await prepare().then(
          () => null,
          (error: unknown) => error,
        );
        assert.ok(
          asked instanceof CashAccountChoiceNeeded,
          'a cash account was chosen in silence: ' + String(asked),
        );
        assert.deepEqual(
          asked.choices.map((one) => [one.accountId, one.code]),
          [
            [account('1000'), '1000'],
            [account('1010'), '1010'],
          ],
        );
        for (const [wrong, why] of [
          [account('1010', other), "another company's cash account"],
          [account('4000'), 'an account that holds no cash'],
        ] as const)
          await assert.rejects(
            prepare(wrong),
            /ledger\.accountInactive/u,
            why + ' was accepted',
          );
        const { review } = await prepare(account('1010'));
        assert.deepEqual(
          review.rows.map((row) => [row[0], row.at(-2), row.at(-1)]),
          [
            ['1010 Account 1010', '12.00', ''],
            ['1100 Account 1100', '', '12.00'],
          ],
        );
        // What was reviewed for one account never posts to the other.
        const input = review.input as {
          arguments: Record<string, string>;
        } & Record<string, unknown>;
        const attempt = (cashAccount: string) =>
          world
            .invoke(ISSUE, {
              ...input,
              arguments: { ...input.arguments, cashAccount },
            } as never)
            .then(
              (result) => result.outcome as string,
              (error: unknown) => String(error),
            );
        assert.match(
          await attempt(account('1000')),
          /previewChanged/u,
          'the money went through an account nobody reviewed',
        );
        assert.equal(await attempt(account('1010')), 'succeeded');
        const { rows } = await pool.query<{ account: string; amount: string }>(
          `SELECT l.account_id::text AS account, l.amount::text AS amount FROM platform.ledger_lines l
             JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
            WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3) AND l.role_id=$4`,
          [...scope, recordId, role('cash')],
        );
        assert.deepEqual(rows, [{ account: account('1010'), amount: '1200' }]);
        // Straight to the bank: it never waits for a deposit.
        assert.deepEqual((await offered()).payments, [second, dollars]);

        // Two people bank one payment at the same moment: both have passed
        // every check before either writes, one deposit stands, the other
        // is refused in words, and the money is in the bank once.
        const booked = async () =>
          (
            await pool.query<{ code: string; amount: string }>(
              `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS amount
                 FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                WHERE (l.tenant_id,l.environment_id,l.company_id,l.currency_code)=($1,$2,$3,'CAD') AND a.account_code IN ('1010','1050')
                GROUP BY 1 ORDER BY 1`,
              [...scope, COMPANY],
            )
          ).rows.map((row) => [row.code, Number(row.amount)]);
        const before = await booked();
        const outcomes = await meet(async () =>
          Promise.all(
            [0, 1].map(() =>
              companyTask('bookkeeping_bank_deposit', {
                date: DAY,
                bankAccountId: '1010',
                receipts: second,
                expectedTotal: '25.00',
              }),
            ),
          ),
        );
        assert.equal(
          outcomes.filter((one) => one === 'succeeded').length,
          1,
          'one payment is in two deposits: ' + JSON.stringify(outcomes),
        );
        // Both waited at the ledger's writer, so the once-only index decided.
        assert.match(
          depositChangedSentence(
            new Error(outcomes.find((one) => one !== 'succeeded')),
          ) ?? 'no words: ' + JSON.stringify(outcomes),
          /no longer waits to be banked/u,
          'the second deposit is refused without words',
        );
        assert.deepEqual(await booked(), [
          ['1010', (before[0]![1] as number) + 2500],
          ['1050', (before[1]![1] as number) - 2500],
        ]);
        assert.deepEqual((await offered()).payments, [dollars]);

        // A journal moved a waiting payment to the bank: the review of its
        // deposit says so with both figures, and still lets a person go on.
        const moved = await write('posting', 7500);
        await write('manual', -7800);
        const warned = await reviewed(moved, '75');
        assert.equal(warned?.kind, 'reviewed');
        assert.match(
          (warned as { shown: Record<string, string> }).shown.expectedTotal!,
          /^CAD 75\.00\. Check this first: undeposited funds holds CAD 0\.00 in the books, and this deposit would leave it at CAD -75\.00\./u,
          'money that a journal moved is banked again without a word',
        );

        // More deposits than the page lists: the oldest is undone by number.
        for (let n = 0; n < 50; n++) {
          const one = await write('posting', 100);
          assert.equal(
            await companyTask('bookkeeping_bank_deposit', {
              date: DAY,
              bankAccountId: '1010',
              receipts: one,
              expectedTotal: '1.00',
            }),
            'succeeded',
          );
        }
        const listed = await undoOffered();
        const undo = listed!.inputs.depositId!;
        assert.equal(undo.options.length, 50);
        assert.equal(undo.typed, true, 'an older deposit cannot be named');
        assert.match(
          listed!.note,
          /The last 50 deposits are listed\. For an older one, type its journal entry number\./u,
        );
        const { rows: oldest } = await pool.query<{ n: string }>(
          `SELECT min(x.entry_number)::text AS n FROM platform.bank_deposits d JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
            WHERE (d.tenant_id,d.environment_id,d.company_id)=($1,$2,$3)`,
          [...scope, COMPANY],
        );
        const old = oldest[0]!.n;
        assert.ok(!undo.options.some((one) => one.value === old));
        const undone = await undoReviewed(old);
        assert.equal(undone?.kind, 'reviewed', JSON.stringify(undone));
        assert.match(
          (undone as { shown: Record<string, string> }).shown.depositId!,
          /^Entry \d+: CAD 10\.00 leaves 1010 Account 1010 /u,
        );
        const noDeposit = async (entry: string, company?: string) => {
          const answer = await undoReviewed(entry, company);
          assert.match(
            JSON.stringify(answer),
            /"refused".*is not a deposit of this company that can be undone/u,
          );
        };
        await noDeposit('999999');
        await noDeposit(first);
        await noDeposit(old, other);
        assert.equal(
          await companyTask('bookkeeping_bank_deposit_void', {
            depositId: old,
            date: DAY,
            reason: 'Wrong slip',
          }),
          'succeeded',
        );
        await noDeposit(old);
        assert.equal((await undoOffered())!.inputs.depositId!.typed, true);
        const { rows: size } = await pool.query<{ size: string }>(
          'SELECT pg_database_size(current_database())::text AS size',
        );
        t.diagnostic('database bytes at the end: ' + size[0]!.size);
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
