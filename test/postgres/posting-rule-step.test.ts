// postgres-suite: postgres-composed
/**
 * POSTING-RULES-1 on PostgreSQL: an owner-built document posts through its
 * approved posting rule on the named step, and nothing else writes the
 * journal. The deposit and cost transfer types, their lifecycles and rules
 * are Customize patches (test/helpers/posting-rule-fixture.ts) installed at
 * boot; every step goes through the real gateway and the generic transition
 * press, which calls `platform.posting_rule_step` (migration 0184) in the
 * step's transaction. Books, accounts and designations are rows written here.
 *
 * Proves: the post step writes the balanced entry by designation; a replay
 * of the same content writes nothing; changed content or date refuses until
 * reversed; the reverse step writes the kernel's exact mirror, dated on the
 * original day while open and today once that period closed (owner ruling
 * 2); a changed posting after a reversal posts afresh under the next
 * ordinal, never taken for a replay (review D2); a closed period, a negative
 * amount (ruling 3) and an undesignated role in another company refuse and
 * roll the step back; a cost transfer's lines post per line and mirror.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { installableOpenItems } from '../helpers/open-item-fixture.js';
import {
  forfeitMember,
  postingRuleCustomized,
  transferMember,
} from '../helpers/posting-rule-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const role = (name: string) => `northstar.ledger:role.${name}`;
const field = (local: string) => `${ns}field.custom_${local}`;

interface Line {
  readonly code: string;
  readonly side: string;
  readonly amount: string;
}
interface Entry {
  readonly entryId: string;
  readonly reason: string;
  readonly day: string;
  readonly ordinal: string;
  readonly lines: readonly Line[];
}

test(
  'POSTING-RULES-1: an approved posting rule posts on its named step through the kernel',
  { timeout: 1_800_000 },
  async () => {
    await withEphemeralPostgres(
      'posting-rule-step',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'posting-rule-step';
        const { authored, bindings } = postingRuleCustomized([
          forfeitMember,
          transferMember,
        ]);
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          compiledApplication: installableOpenItems(authored, bindings),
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
            String(connection.database),
            databaseUrl,
            tenantSlug,
          );
          const scope = Object.values(
            (
              await pool.query<{ tenant: string; environment: string }>(
                'SELECT p.tenant_id AS tenant,p.environment_id AS environment FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
                [tenantSlug],
              )
            ).rows[0]!,
          );
          const succeeded = async (
            pending: ReturnType<typeof world.invoke>,
          ) => {
            const result = await pending;
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result;
          };
          /** The refusal a step meets (its plain sentence), or 'succeeded'. */
          const outcome = (pending: ReturnType<typeof world.invoke>) =>
            pending.then(
              (result) =>
                result.outcome === 'succeeded'
                  ? 'succeeded'
                  : JSON.stringify(result),
              (error: unknown) =>
                `${String((error as { code?: string }).code ?? '')} ${String((error as Error).message ?? error)}`,
            );

          // A second company, then books, accounts and designations.
          const second = randomUUID();
          await succeeded(
            world.invoke('legal_entity_create', {
              recordId: second,
              relations: {},
              values: {
                [`${ns}field.legal_entity_name`]: 'Second company',
                [`${ns}field.legal_entity_code`]: 'PR2',
                [`${ns}field.legal_entity_is_default`]: false,
                [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
              },
            }),
          );
          const accounts = new Map<string, string>();
          for (const company of [COMPANY, second]) {
            await pool.query(
              'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)',
              [...scope, company, '2026-01-01'],
            );
            await pool.query(
              'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
              [...scope, company],
            );
            await pool.query(
              'INSERT INTO platform.ledger_account_maps(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
              [...scope, company],
            );
            for (const [code, kind] of [
              ['2300', 'other_current_liability'],
              ['4900', 'other_income'],
              ['6000', 'expense'],
              ['1400', 'prepaid_expense'],
            ] as const) {
              const id = randomUUID();
              accounts.set(`${company}:${code}`, id);
              await pool.query(
                'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)',
                [...scope, company, id, code, role(kind)],
              );
              // Only the main company designates its accounts (explicitly);
              // the second company designates none.
              if (company === COMPANY)
                await pool.query(
                  'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)',
                  [...scope, company, role(kind), id],
                );
            }
          }
          const entries = async (db: Pool, record: string): Promise<Entry[]> =>
            (
              await db.query<Entry>(
                `SELECT x.entry_id AS "entryId", x.reason_code AS reason,
                        to_char(x.accounting_date,'YYYY-MM-DD') AS day,
                        x.source_line_set_version::text AS ordinal,
                        (SELECT json_agg(json_build_object('code',a.account_code,'side',l.side,'amount',l.amount::text) ORDER BY l.line_number)
                           FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                          WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id)) AS lines
                   FROM platform.ledger_entries x
                  WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3)
                  ORDER BY x.source_line_set_version`,
                [...scope, record],
              )
            ).rows;

          const client = randomUUID();
          await succeeded(
            world.invoke('custom_client_create', {
              recordId: client,
              values: { [field('client_name')]: 'A client' },
              relations: {},
            }),
          );
          const revisions = new Map<string, number>();
          const depositIn = async (
            company: string,
            kept: string,
            day = '2026-12-10',
          ) => {
            const recordId = randomUUID();
            await succeeded(
              world.invoke('custom_deposit_create', {
                recordId,
                legalEntityId: company,
                values: {
                  [field('deposit_name')]: 'Deposit',
                  [field('deposit_currency')]: 'CAD',
                  [field('deposit_received_on')]: day,
                  [field('deposit_amount')]: '400',
                  [field('deposit_kept')]: kept,
                },
                relations: {
                  [`${ns}relation.custom_deposit_client`]: client,
                },
              }),
            );
            revisions.set(recordId, 1);
            return recordId;
          };
          /** Takes a step; the record's revision advances only when it succeeds. */
          const stepOf = async (
            local: string,
            recordId: string,
          ): Promise<string> => {
            const result = await outcome(
              world.invoke(`custom_${local}`, {
                recordId,
                expectedRevision: revisions.get(recordId)!,
              }),
            );
            if (result === 'succeeded')
              revisions.set(recordId, revisions.get(recordId)! + 1);
            return result;
          };
          const edit = async (
            local: string,
            recordId: string,
            patch: Record<string, string>,
          ) => {
            await succeeded(
              world.invoke(`custom_${local}_update`, {
                recordId,
                expectedRevision: revisions.get(recordId)!,
                patch,
              }),
            );
            revisions.set(recordId, revisions.get(recordId)! + 1);
          };
          const lines = (entry: Entry | undefined) =>
            entry?.lines.map((l) => [l.code, l.side, l.amount]);

          // 1. The post step writes the rule's entry by designation.
          const kept = await depositIn(COMPANY, '150');
          assert.equal(
            await stepOf('deposit_action_forfeit', kept),
            'succeeded',
          );
          let posted = await entries(pool, kept);
          assert.equal(posted.length, 1, 'an approved rule posted nothing');
          assert.deepEqual(
            [posted[0]!.reason, posted[0]!.day, posted[0]!.ordinal],
            ['postingRule.post', '2026-12-10', '1'],
          );
          assert.deepEqual(lines(posted[0]), [
            ['2300', 'D', '15000'],
            ['4900', 'C', '15000'],
          ]);

          // 2. A step back that is not the reverse step, then the post step
          // again with the same content: a replay writes nothing.
          assert.equal(
            await stepOf('deposit_action_recheck', kept),
            'succeeded',
          );
          assert.equal(
            await stepOf('deposit_action_forfeit', kept),
            'succeeded',
          );
          assert.equal(
            (await entries(pool, kept)).length,
            1,
            'replay posted twice',
          );

          // 3. Changed amounts or date while posted refuse (the step rolls
          // back) until the record is reversed (review D4).
          assert.equal(
            await stepOf('deposit_action_recheck', kept),
            'succeeded',
          );
          await edit('deposit', kept, { [field('deposit_kept')]: '160' });
          assert.match(
            await stepOf('deposit_action_forfeit', kept),
            /MODULE_POSTING_RULE_REFUSED.*already posted with other amounts/su,
          );
          await edit('deposit', kept, {
            [field('deposit_kept')]: '150',
            [field('deposit_received_on')]: '2026-12-05',
          });
          assert.match(
            await stepOf('deposit_action_forfeit', kept),
            /already posted on another date/u,
            'a changed date left the entry in the old period',
          );
          await edit('deposit', kept, {
            [field('deposit_received_on')]: '2026-12-10',
          });
          assert.equal(
            await stepOf('deposit_action_forfeit', kept),
            'succeeded',
          );
          assert.equal((await entries(pool, kept)).length, 1);

          // 4. The reverse step writes the kernel's exact mirror, on the
          // original day while that period is open.
          assert.equal(
            await stepOf('deposit_action_restore', kept),
            'succeeded',
          );
          posted = await entries(pool, kept);
          assert.equal(posted.length, 2);
          assert.deepEqual(
            [posted[1]!.reason, posted[1]!.day, posted[1]!.ordinal],
            ['postingRule.reverse', '2026-12-10', '2'],
          );
          assert.deepEqual(
            lines(posted[1]),
            lines(posted[0])!.map(([code, side, amount]) => [
              code,
              side === 'D' ? 'C' : 'D',
              amount,
            ]),
            'reversal does not mirror exactly',
          );
          // Posting again after the reversal writes a fresh entry.
          assert.equal(
            await stepOf('deposit_action_forfeit', kept),
            'succeeded',
          );
          assert.equal((await entries(pool, kept)).length, 3);

          // 5. Reversed and changed, the same header posts afresh under the
          // next ordinal: never taken for a replay of the first (review D2).
          assert.equal(
            await stepOf('deposit_action_restore', kept),
            'succeeded',
          );
          await edit('deposit', kept, { [field('deposit_kept')]: '160' });
          assert.equal(
            await stepOf('deposit_action_forfeit', kept),
            'succeeded',
          );
          posted = await entries(pool, kept);
          assert.deepEqual(
            posted.map((e) => [e.reason, e.ordinal]),
            [
              ['postingRule.post', '1'],
              ['postingRule.reverse', '2'],
              ['postingRule.post', '3'],
              ['postingRule.reverse', '4'],
              ['postingRule.post', '5'],
            ],
            'a changed posting was dropped as a replay',
          );
          assert.deepEqual(lines(posted[4]), [
            ['2300', 'D', '16000'],
            ['4900', 'C', '16000'],
          ]);

          // 6. A closed period refuses the post step and rolls it back.
          await setClosedThroughAsOwner(
            pool,
            'UPDATE platform.ledger_companies SET closed_through=$4 WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
            [...scope, COMPANY, '2026-12-10'],
          );
          const late = await depositIn(COMPANY, '50', '2026-12-08');
          assert.match(
            await stepOf('deposit_action_forfeit', late),
            /books are closed through 2026-12-10/u,
            'posted into a closed period',
          );
          assert.equal((await entries(pool, late)).length, 0);
          // Owner ruling 2: the posted deposit's period closed, so its
          // reversal is dated on today's business day, never in that period.
          assert.equal(
            await stepOf('deposit_action_restore', kept),
            'succeeded',
          );
          const today = (
            await pool.query<{ day: string }>(
              "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false), to_char(north_star_internal.ledger_business_day($3, clock_timestamp()),'YYYY-MM-DD') AS day",
              [...scope, COMPANY],
            )
          ).rows[0]!.day;
          posted = await entries(pool, kept);
          assert.deepEqual(
            [posted[5]!.reason, posted[5]!.day],
            ['postingRule.reverse', today],
          );
          assert.ok(today > '2026-12-10');
          await setClosedThroughAsOwner(
            pool,
            'UPDATE platform.ledger_companies SET closed_through=NULL WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
            [...scope, COMPANY],
          );

          // 7. Owner ruling 3: a negative amount refuses, never flips sides.
          const negative = await depositIn(COMPANY, '-20');
          assert.match(
            await stepOf('deposit_action_forfeit', negative),
            /negative/u,
          );
          assert.equal((await entries(pool, negative)).length, 0);

          // 8. Another company resolves only its own designations: an
          // undesignated role refuses, never the main company's account.
          const elsewhere = await depositIn(second, '150');
          assert.match(
            await stepOf('deposit_action_forfeit', elsewhere),
            /no account designated for other current liability/u,
            'resolved another company’s designation',
          );
          assert.equal((await entries(pool, elsewhere)).length, 0);

          // 9. A cost transfer posts each line and their sum, and mirrors.
          const transfer = randomUUID();
          await succeeded(
            world.invoke('custom_cost_transfer_create', {
              recordId: transfer,
              legalEntityId: COMPANY,
              values: {
                [field('cost_transfer_name')]: 'December',
                [field('cost_transfer_currency')]: 'CAD',
                [field('cost_transfer_transfer_date')]: '2026-12-12',
              },
              relations: {},
            }),
          );
          revisions.set(transfer, 1);
          const lineIds = [randomUUID(), randomUUID()].sort();
          for (const [index, amount] of ['32.5', '10'].entries())
            await succeeded(
              world.invoke('custom_cost_transfer_lines_create', {
                recordId: lineIds[index]!,
                legalEntityId: COMPANY,
                values: {
                  [field('cost_transfer_lines_line_number')]: String(index + 1),
                  [field('cost_transfer_lines_amount')]: amount,
                },
                relations: {
                  [`${ns}relation.custom_cost_transfer_lines_parent`]: transfer,
                },
              }),
            );
          const header = await world.read('custom_cost_transfer', transfer);
          revisions.set(transfer, header.revision);
          assert.equal(
            await stepOf('cost_transfer_action_approve', transfer),
            'succeeded',
          );
          assert.equal(
            await stepOf('cost_transfer_action_cancel', transfer),
            'succeeded',
          );
          const transferred = await entries(pool, transfer);
          assert.deepEqual(lines(transferred[0]), [
            ['6000', 'D', '3250'],
            ['6000', 'D', '1000'],
            ['1400', 'C', '4250'],
          ]);
          assert.deepEqual(lines(transferred[1]), [
            ['6000', 'C', '3250'],
            ['6000', 'C', '1000'],
            ['1400', 'D', '4250'],
          ]);
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
