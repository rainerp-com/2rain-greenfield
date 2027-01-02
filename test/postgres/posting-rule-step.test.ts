// postgres-suite: postgres-composed
/**
 * POSTING-RULES-1 on PostgreSQL: an owner-built document posts through its
 * approved posting rule on the named step, and nothing else writes the
 * journal. The deposit and cost transfer types, their lifecycles and rules
 * are Customize patches (test/helpers/posting-rule-fixture.ts) installed at
 * boot; every step and edit goes through the real gateway and the generic
 * press, which calls `platform.posting_rule_step` (migration 0210) in the
 * write's transaction. Books and accounts are rows written here; no account
 * is named for its kind (RULE-ACCOUNT-1: naming them here hid that a company
 * could not).
 *
 * Proves: the post step writes the balanced entry on the only account of each
 * kind; while it
 * is posted, an edit that changes what the rule posts, a line added, and a
 * step out of the posted state other than the reverse step are refused on
 * the first press (orchestrator ruling 2); the kernel itself writes nothing
 * for a replay and refuses changed content or date, a record that did not
 * take the step in the transaction, and a release that is not the active one;
 * the writer refuses a rule post shaped as a mirror; the reverse step writes
 * the kernel's exact mirror dated as the original, refused while that period
 * is closed and posted on the original day after a reopen (owner ruling 2,
 * corrected); a changed posting after a reversal posts afresh under the next
 * ordinal (review D2); a closed period, a negative amount (ruling 3) and an
 * role another company has no account for refuse and roll the step back; a cost
 * transfer's lines post per line and mirror; an ended rule posts nothing and
 * a replaced rule posts its new version.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool, PoolClient } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { privateCount } from '../helpers/change-count.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { installableOpenItems } from '../helpers/open-item-fixture.js';
import {
  DEPOSIT,
  deposit as depositField,
  forfeitMember,
  ORDER_LINES_PARENT,
  orderField,
  orderLine,
  orderMember,
  progressPatches,
  postingRuleCustomized,
  role as ledgerRole,
  state as stateId,
  step as stepId,
  TRANSFER_LINES,
  TRANSFER_LINES_PARENT,
  transferLine,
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
  readonly version: number;
  readonly lines: readonly Line[];
}

/** Boots the composed application with the patches, books and accounts. */
async function withBooks(
  name: string,
  patches: readonly unknown[],
  body: (books: Awaited<ReturnType<typeof setUp>>) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const { authored, bindings } = postingRuleCustomized(patches);
      const runtime = await createComposedApplicationRuntime({
        capabilityOperationExecutorFactories: [
          INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
          RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
          ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
        ],
        compiledApplication: installableOpenItems(authored, bindings),
        databaseUrl,
        tenantSlug: name,
        migrationsDirectory,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      });
      try {
        await body(
          await setUp(
            pool,
            worldOver(runtime, String(connection.database), databaseUrl, name),
            name,
          ),
        );
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

async function setUp(
  pool: Pool,
  world: ReturnType<typeof worldOver>,
  tenantSlug: string,
) {
  const pointer = (
    await pool.query<{ tenant: string; environment: string; release: string }>(
      'SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
      [tenantSlug],
    )
  ).rows[0]!;
  const scope = [pointer.tenant, pointer.environment];
  const succeeded = async (pending: ReturnType<typeof world.invoke>) => {
    const result = await pending;
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result;
  };
  /** The refusal a write meets (its plain sentence), or 'succeeded'. */
  const outcome = (pending: ReturnType<typeof world.invoke>) =>
    pending.then(
      (result) =>
        result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result),
      (error: unknown) =>
        `${String((error as { code?: string }).code ?? '')} ${String((error as Error).message ?? error)}`,
    );

  // A second company, then books and accounts.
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
      // The second company has no account for what is owed.
      if (company === second && code === '2300') continue;
      const id = randomUUID();
      await pool.query(
        'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)',
        [...scope, company, id, code, role(kind)],
      );
    }
  }
  const entries = async (
    db: Pool | PoolClient,
    record: string,
  ): Promise<Entry[]> =>
    (
      await db.query<Entry>(
        `SELECT x.entry_id AS "entryId", x.reason_code AS reason,
                to_char(x.accounting_date,'YYYY-MM-DD') AS day,
                x.source_line_set_version::text AS ordinal, x.rule_version AS version,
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
  const stepOf = async (local: string, recordId: string): Promise<string> => {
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
  /** Edits a record; the revision advances only when it succeeds. */
  const edit = async (
    local: string,
    recordId: string,
    patch: Record<string, string>,
  ): Promise<string> => {
    const result = await outcome(
      world.invoke(`custom_${local}_update`, {
        recordId,
        expectedRevision: revisions.get(recordId)!,
        patch,
      }),
    );
    if (result === 'succeeded')
      revisions.set(recordId, revisions.get(recordId)! + 1);
    return result;
  };
  const lines = (entry: Entry | undefined) =>
    entry?.lines.map((l) => [l.code, l.side, l.amount]);
  const transferIn = async (amounts: readonly string[]) => {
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
    const lineIds = amounts.map(() => randomUUID()).sort();
    for (const [index, amount] of amounts.entries())
      await succeeded(addLine(transfer, lineIds[index]!, index + 1, amount));
    revisions.set(
      transfer,
      (await world.read('custom_cost_transfer', transfer)).revision,
    );
    return transfer;
  };
  const addLine = (
    transfer: string,
    recordId: string,
    number: number,
    amount: string,
  ) =>
    world.invoke('custom_cost_transfer_lines_create', {
      recordId,
      legalEntityId: COMPANY,
      values: {
        [field('cost_transfer_lines_line_number')]: String(number),
        [field('cost_transfer_lines_amount')]: amount,
      },
      relations: {
        [`${ns}relation.custom_cost_transfer_lines_parent`]: transfer,
      },
    });
  /**
   * Runs `body` in one READ COMMITTED transaction under the tenant's trusted
   * scope, then rolls it back: the kernel called directly, as the press does.
   */
  const inKernel = async <T>(
    body: (db: PoolClient) => Promise<T>,
  ): Promise<T> => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        scope,
      );
      return await body(db);
    } finally {
      await db.query('ROLLBACK');
      db.release();
    }
  };
  /** The deposit's physical table and the bound columns of its fields. */
  const depositStorage = await inKernel(
    async (db) =>
      (
        await db.query<{
          table: string;
          kept: string;
          day: string;
          state: string;
        }>(
          `SELECT h->>'physicalTableName' AS table,
              north_star_internal.ledger_bound_column(h, $2) AS kept,
              north_star_internal.ledger_bound_column(h, $3) AS day,
              north_star_internal.ledger_bound_column(h, (SELECT r->>'stateFieldId'
                FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
                  'northstar.compiler:projection-family.query-catalog')#>'{postingRules,rules}') r
               WHERE r->>'sourceTypeId' = $4)) AS state
         FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
           'northstar.compiler:projection-family.storage-target')->'entities') h
        WHERE h->>'entityId' = $4`,
          [
            pointer.release,
            depositField('kept'),
            depositField('received_on'),
            DEPOSIT,
          ],
        )
      ).rows[0]!,
  );
  /** The kernel's answer (or its refusal) to the named step on the record. */
  const kernelStep = async (
    db: PoolClient,
    transition: string | null,
    record: string,
    release = pointer.release,
    entity = DEPOSIT,
    company: string | null = COMPANY,
  ): Promise<string> => {
    await db.query('SAVEPOINT kernel_step');
    try {
      const result = await db.query<{ answer: { status?: string } | null }>(
        'SELECT platform.posting_rule_step($1,$2,$3,$4,$5) AS answer',
        [release, entity, transition, record, company],
      );
      await db.query('RELEASE SAVEPOINT kernel_step');
      return String(result.rows[0]!.answer?.status);
    } catch (error) {
      await db.query('ROLLBACK TO SAVEPOINT kernel_step');
      // ROLLBACK TO starts a new subtransaction. Release it so the next
      // step's UPDATE has the top-level xmin checked by the kernel.
      await db.query('RELEASE SAVEPOINT kernel_step');
      return String((error as Error).message);
    }
  };
  /** The step's own UPDATE: touches the row (and changes the named columns). */
  const touch = (
    db: PoolClient,
    record: string,
    set: Record<string, string> = {},
  ) =>
    db.query(
      `UPDATE north_star_module.${depositStorage.table} SET revision = revision${Object.keys(
        set,
      )
        .map((column, index) => `, ${column} = $${index + 3}`)
        .join('')} WHERE record_id = $1 AND legal_entity_id = $2`,
      [record, COMPANY, ...Object.values(set)],
    );
  return {
    pool,
    world,
    scope,
    pointer,
    second,
    succeeded,
    outcome,
    entries,
    depositIn,
    stepOf,
    edit,
    lines,
    transferIn,
    addLine,
    inKernel,
    depositStorage,
    kernelStep,
    touch,
    revisions,
  };
}

test(
  'POSTING-RULES-1: an approved posting rule posts on its named step through the kernel',
  { timeout: 1_800_000 },
  async () => {
    await withBooks(
      'posting-rule-step',
      [forfeitMember, transferMember],
      async ({
        pool,
        world,
        scope,
        pointer,
        second,
        entries,
        depositIn,
        stepOf,
        edit,
        lines,
        transferIn,
        addLine,
        outcome,
        inKernel,
        depositStorage,
        kernelStep,
        touch,
        revisions,
      }) => {
        const forfeit = stepId('deposit_forfeit');
        // 1. The post step writes the rule's entry by designation.
        const kept = await depositIn(COMPANY, '150');
        assert.equal(await stepOf('deposit_action_forfeit', kept), 'succeeded');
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

        const {
          rows: [source],
        } = await pool.query<{ rule: string }>(
          'SELECT rule_id AS rule FROM platform.ledger_entries WHERE entry_id=$1',
          [posted[0]!.entryId],
        );
        const activePosts = await privateCount(pool, {
          tenant: pointer.tenant,
          environment: pointer.environment,
          company: COMPANY,
          what: 'posted',
          entity: DEPOSIT,
          part: source!.rule,
        });
        assert.equal(await activePosts(), '1', 'a post was missed');
        assert.equal(
          await activePosts({ company: second }),
          '0',
          'a post crossed into the other company',
        );
        assert.equal(
          await activePosts({ company: randomUUID() }),
          null,
          'no books was treated as empty books',
        );
        assert.equal(
          await activePosts({ entity: TRANSFER_LINES }),
          null,
          'the wrong type returned zero',
        );
        assert.equal(
          await activePosts({ part: source!.rule + '.other' }),
          null,
          'an unknown rule returned zero',
        );

        // 2. Orchestrator ruling 2, on the first press: while posted, an
        // edit to what the rule reads and a step out of the posted state
        // other than the reverse step are refused; an edit to a field the
        // rule does not read is not.
        assert.match(
          await edit('deposit', kept, { [field('deposit_kept')]: '160' }),
          /MODULE_POSTING_RULE_REFUSED.*This record is posted\. Take its reverse step before changing it\./su,
          'an edit changed a posted record',
        );
        assert.match(
          await edit('deposit', kept, {
            [field('deposit_received_on')]: '2026-12-05',
          }),
          /This record is posted\. Take its reverse step before changing it\./u,
          'a date edit moved a posted record',
        );
        assert.equal(
          await edit('deposit', kept, {
            [field('deposit_name')]: 'Renamed deposit',
          }),
          'succeeded',
        );
        assert.match(
          await stepOf('deposit_action_recheck', kept),
          /Only its reverse step takes it out of its posted state/u,
          'left the posted state without its reverse step',
        );
        assert.equal(
          (await world.read('custom_deposit', kept)).values[
            field('deposit_kept')
          ],
          '150.00',
        );
        assert.equal((await entries(pool, kept)).length, 1);

        // 3. The kernel itself, called as the press calls it: the same step
        // again with the same content writes nothing; changed content or
        // date refuses until reversed (reviews D2, D4); a record that did
        // not take the step in this transaction, or is not in the step's
        // state, refuses; a release that is not the active one refuses.
        await inKernel(async (db) => {
          await touch(db, kept);
          assert.equal(
            await kernelStep(db, forfeit, kept),
            'unchanged',
            'replay posted twice',
          );
          assert.equal(
            (await entries(db, kept)).length,
            1,
            'replay posted twice',
          );
        });
        await inKernel(async (db) => {
          await touch(db, kept, { [depositStorage.kept]: '160' });
          assert.match(
            await kernelStep(db, forfeit, kept),
            /^postingRule\.alreadyPosted/u,
            'changed amounts were taken for a replay',
          );
        });
        await inKernel(async (db) => {
          await touch(db, kept, { [depositStorage.day]: '2026-12-05' });
          assert.match(
            await kernelStep(db, forfeit, kept),
            /^postingRule\.dateChanged/u,
            'a changed date left the entry in the old period',
          );
        });
        // The kernel's own guard, beneath the press's lock (which refuses
        // these first): a write that changes what the rule posts, and a step
        // out of the posted state other than the reverse step, refuse.
        await inKernel(async (db) => {
          await touch(db, kept, { [depositStorage.kept]: '160' });
          assert.match(
            await kernelStep(db, null, kept),
            /^postingRule\.recordPosted/u,
            'an edit changed a posted record',
          );
        });
        await inKernel(async (db) => {
          await touch(db, kept, {
            [depositStorage.state]: stateId('deposit_held'),
          });
          assert.match(
            await kernelStep(db, stepId('deposit_recheck'), kept),
            /^postingRule\.leftPosted/u,
            'left the posted state without its reverse step',
          );
        });
        await inKernel(async (db) => {
          assert.match(
            await kernelStep(db, forfeit, kept),
            /^postingRule\.recordChanged/u,
            'a step not taken in this transaction posted',
          );
        });
        const held = await depositIn(COMPANY, '150');
        await inKernel(async (db) => {
          await touch(db, held);
          assert.match(
            await kernelStep(db, forfeit, held),
            /^postingRule\.recordChanged/u,
            'a record not in the step’s state posted',
          );
          assert.equal((await entries(db, held)).length, 0);
        });
        await inKernel(async (db) => {
          await touch(db, kept);
          // The release is superseded (its pointer gone; the owner-only
          // replica role skips the activation guard, inside this rollback).
          await db.query('SET LOCAL session_replication_role = replica');
          await db.query(
            'DELETE FROM platform.active_release_pointers WHERE (tenant_id,environment_id,release_id)=($1,$2,$3)',
            [...scope, pointer.release],
          );
          await db.query('SET LOCAL session_replication_role = origin');
          assert.match(
            await kernelStep(db, forfeit, kept),
            /^ledger\.staleRelease/u,
            'a release that is not the active one posted',
          );
        });
        // The writer: a rule's post is never a mirror of another entry.
        await inKernel(async (db) => {
          const original = posted[0]!.entryId;
          const written = await db
            .query(
              `SELECT north_star_internal.ledger_write_entry($1,$2,'posting',jsonb_build_object('civil','2026-12-10'),'CAD',NULL,
                 jsonb_build_object('sourceTypeId',$3::text,'recordId',$4::uuid,'sourceHeaderRevision',9,'sourceLineSetVersion',99,
                   'ruleId',$5::text,'ruleVersion',1,'reasonCode','postingRule.post','requestKey','forged','stepId',$6::text),$7)`,
              [
                pointer.release,
                COMPANY,
                DEPOSIT,
                kept,
                (
                  await db.query<{ rule: string }>(
                    'SELECT rule_id AS rule FROM platform.ledger_entries WHERE entry_id=$1',
                    [original],
                  )
                ).rows[0]!.rule,
                forfeit,
                original,
              ],
            )
            .then(
              () => 'written',
              (error: unknown) => String((error as Error).message),
            );
          assert.match(
            written,
            /^ledger\.invalidEntry/u,
            'a rule post was written as a mirror',
          );
        });

        // The ID and xmin alone do not prove which company was written.
        await inKernel(async (db) => {
          await touch(db, kept);
          for (const company of [null, second])
            assert.match(
              await kernelStep(
                db,
                forfeit,
                kept,
                pointer.release,
                DEPOSIT,
                company,
              ),
              /^postingRule\.recordChanged/u,
              'the step used an unselected company',
            );
        });
        // Both companies have a live record with the same ID. Only one
        // holds an entry. The edit guard and the reverse must agree.
        const other = await depositIn(second, '75');
        await inKernel(async (db) => {
          const shadow = await db.query(
            `UPDATE north_star_module.${depositStorage.table} SET record_id = $1
             WHERE legal_entity_id = $2 AND record_id = $3`,
            [kept, second, other],
          );
          assert.equal(shadow.rowCount, 1);
          await touch(db, kept, { [depositStorage.kept]: '160' });
          assert.match(
            await kernelStep(db, null, kept),
            /^postingRule\.recordPosted/u,
            'the edit guard mixed up companies',
          );
          assert.equal(
            await kernelStep(db, null, kept, pointer.release, DEPOSIT, second),
            'open',
            'the edit guard mixed up companies',
          );
          await touch(db, kept, {
            [depositStorage.state]: stateId('deposit_held'),
            [depositStorage.kept]: '150',
          });
          const eligible = await db.query<{ company: string }>(
            `SELECT legal_entity_id AS company FROM north_star_module.${depositStorage.table}
             WHERE record_id = $1 AND ${depositStorage.state} = $2 AND archived_at IS NULL
               AND xmin = pg_current_xact_id()::xid`,
            [kept, stateId('deposit_held')],
          );
          assert.deepEqual(
            eligible.rows.map(({ company }) => company).sort(),
            [COMPANY, second].sort(),
            'both companies must have a record eligible for the reverse step',
          );
          const reverse = stepId('deposit_restore');
          assert.equal(
            await kernelStep(
              db,
              reverse,
              kept,
              pointer.release,
              DEPOSIT,
              second,
            ),
            'nothing',
            'the reversal found an entry in another company',
          );
          assert.equal((await entries(db, kept)).length, 1);
          assert.equal(await kernelStep(db, reverse, kept), 'posted');
          assert.equal((await entries(db, kept)).length, 2);
        });

        // 4. The reverse step writes the kernel's exact mirror, dated as
        // the original.
        assert.equal(await stepOf('deposit_action_restore', kept), 'succeeded');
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
        assert.equal(
          await activePosts(),
          '0',
          'a reversed post was still under way',
        );
        // Posting again after the reversal writes a fresh entry.
        assert.equal(await stepOf('deposit_action_forfeit', kept), 'succeeded');
        assert.equal((await entries(pool, kept)).length, 3);

        // 5. Reversed and changed, the same header posts afresh under the
        // next ordinal: never taken for a replay of the first (review D2).
        assert.equal(await stepOf('deposit_action_restore', kept), 'succeeded');
        assert.equal(
          await edit('deposit', kept, { [field('deposit_kept')]: '160' }),
          'succeeded',
        );
        assert.equal(await stepOf('deposit_action_forfeit', kept), 'succeeded');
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
        assert.equal(
          await activePosts(),
          '1',
          'successive postings counted the record more than once',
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
        // Owner ruling 2 (corrected by the orchestrator): the posted
        // deposit's period closed, so its reversal is refused, never moved
        // to another day; the deposit stays forfeited and nothing is written.
        assert.match(
          await stepOf('deposit_action_restore', kept),
          /This record was posted on a day in a period that is closed through 2026-12-10\. Reopen that period before reversing it\./u,
          'a reversal was moved out of its closed period',
        );
        // The step rolled back: the revision did not move, and Restore
        // (taken only from Forfeited) succeeds below at that same revision.
        assert.equal(
          (await world.read('custom_deposit', kept)).revision,
          revisions.get(kept),
        );
        assert.equal((await entries(pool, kept)).length, 5);
        // A reopen lets the same step post, on the original day.
        await setClosedThroughAsOwner(
          pool,
          'UPDATE platform.ledger_companies SET closed_through=NULL WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
          [...scope, COMPANY],
        );
        assert.equal(await stepOf('deposit_action_restore', kept), 'succeeded');
        posted = await entries(pool, kept);
        assert.deepEqual(
          [posted[5]!.reason, posted[5]!.day, posted[5]!.ordinal],
          ['postingRule.reverse', '2026-12-10', '6'],
        );

        // 7. Owner ruling 3: a negative amount refuses, never flips sides.
        const negative = await depositIn(COMPANY, '-20');
        assert.match(
          await stepOf('deposit_action_forfeit', negative),
          /An amount this step posts is negative/u,
          'a negative amount was posted on the other side',
        );
        assert.equal((await entries(pool, negative)).length, 0);

        // 8. Another company finds only its own accounts: a kind it has none
        // of refuses, never the main company's account.
        const elsewhere = await depositIn(second, '150');
        assert.match(
          await stepOf('deposit_action_forfeit', elsewhere),
          /no active account for “Other current debts”/u,
          'resolved another company’s account',
        );
        assert.equal((await entries(pool, elsewhere)).length, 0);

        // 9. A cost transfer posts each line and their sum, refuses a line
        // added while posted, and mirrors.
        const transfer = await transferIn(['32.5', '10']);
        assert.equal(
          await stepOf('cost_transfer_action_approve', transfer),
          'succeeded',
        );
        // The line table's own guard already refuses a line added to an
        // approved transfer; the kernel's guard holds beneath it: a line of
        // a posted record whose amount changed refuses as its document.
        assert.notEqual(
          await outcome(addLine(transfer, randomUUID(), 3, '5')),
          'succeeded',
        );
        await inKernel(async (db) => {
          const line = (
            await db.query<{ table: string; amount: string; parent: string }>(
              `SELECT c->>'physicalTableName' AS table,
                      north_star_internal.ledger_bound_column(c, $2) AS amount,
                      (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(p->'relations') r
                        WHERE r->>'relationId' = $4) AS parent
                 FROM north_star_internal.ledger_release_projection($1,
                   'northstar.compiler:projection-family.storage-target') p,
                      jsonb_array_elements(p->'entities') c
                WHERE c->>'entityId' = $3`,
              [
                pointer.release,
                transferLine('amount'),
                TRANSFER_LINES,
                TRANSFER_LINES_PARENT,
              ],
            )
          ).rows[0]!;
          const changed = (
            await db.query<{ id: string }>(
              `UPDATE north_star_module.${line.table} SET ${line.amount} = 99
                WHERE record_id = (SELECT record_id FROM north_star_module.${line.table}
                  WHERE ${line.parent} = $1 ORDER BY record_id LIMIT 1) RETURNING record_id AS id`,
              [transfer],
            )
          ).rows[0]!.id;
          assert.match(
            await kernelStep(
              db,
              null,
              changed,
              pointer.release,
              TRANSFER_LINES,
            ),
            /^postingRule\.recordPosted/u,
            'a changed line of a posted record was admitted',
          );
        });
        revisions.set(
          transfer,
          (await world.read('custom_cost_transfer', transfer)).revision,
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
      },
    );
  },
);

test(
  'POSTING-RULES-1: an ended rule posts nothing; a replaced rule posts its new version',
  { timeout: 1_800_000 },
  async () => {
    await withBooks(
      'posting-rule-ended',
      [
        forfeitMember,
        { kind: 'endPostingRule', schemaVersion: 'v6', entity: DEPOSIT },
        transferMember,
        {
          ...transferMember,
          replace: true,
          legs: [
            transferMember.legs[0],
            {
              ...transferMember.legs[1],
              roleId: ledgerRole('other_current_liability'),
            },
          ],
        },
      ],
      async ({ pool, entries, depositIn, stepOf, lines, transferIn }) => {
        const ended = await depositIn(COMPANY, '150');
        assert.equal(
          await stepOf('deposit_action_forfeit', ended),
          'succeeded',
        );
        assert.equal(
          (await entries(pool, ended)).length,
          0,
          'an ended rule still posted',
        );
        // Nothing posted, nothing held: the record moves freely.
        assert.equal(
          await stepOf('deposit_action_recheck', ended),
          'succeeded',
        );
        const transfer = await transferIn(['20']);
        assert.equal(
          await stepOf('cost_transfer_action_approve', transfer),
          'succeeded',
        );
        const [entry] = await entries(pool, transfer);
        assert.equal(
          entry?.version,
          2,
          'a replaced rule posted its old version',
        );
        assert.deepEqual(lines(entry), [
          ['6000', 'D', '2000'],
          ['2300', 'C', '2000'],
        ]);
      },
    );
  },
);

test(
  'SUPPLIER-CREDIT-1: a posting rule never reaches Price difference',
  { timeout: 1_800_000 },
  async () => {
    // No rule may name the role.
    assert.throws(
      () =>
        postingRuleCustomized([
          {
            ...transferMember,
            legs: [
              {
                ...transferMember.legs[0],
                roleId: ledgerRole('purchase_price_variance'),
              },
              transferMember.legs[1],
            ],
          },
        ]),
      /A rule may not post the role northstar\.ledger:role\.purchase_price_variance/u,
      'a posting rule may name Price difference',
    );
    // Nor does Expense, which a rule may name, once pointed at the account by
    // a row that no act of the books would write.
    await withBooks(
      'posting-rule-difference',
      [forfeitMember, transferMember],
      async ({ pool, scope, entries, stepOf, transferIn }) => {
        const id = randomUUID();
        await pool.query(
          "INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,'5100',$5,true,'5100')",
          [...scope, COMPANY, id, role('purchase_price_variance')],
        );
        await pool.query(
          'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)',
          [...scope, COMPANY, role('expense'), id],
        );
        const transfer = await transferIn(['20']);
        const said = await stepOf('cost_transfer_action_approve', transfer);
        assert.match(
          said,
          /MODULE_POSTING_RULE_REFUSED/u,
          'a posting rule reached Price difference',
        );
        assert.deepEqual(await entries(pool, transfer), []);
      },
    );
  },
);

test(
  'POSTING-RULES-1: every writer of a posted record meets the lock in the shared mutation preparation',
  { timeout: 1_800_000 },
  async () => {
    await withBooks(
      'posting-rule-lock',
      [forfeitMember, transferMember, ...progressPatches, orderMember],
      async ({
        pool,
        world,
        entries,
        depositIn,
        stepOf,
        edit,
        addLine,
        outcome,
        revisions,
      }) => {
        const sentence =
          /MODULE_POSTING_RULE_REFUSED.*This record is posted\. Take its reverse step before changing it\./su;
        const read = async (type: string, id: string) =>
          world.read(`custom_${type}`, id);
        /** Archives a record through the press; the outcome or its refusal. */
        const archive = async (type: string, id: string) =>
          outcome(
            world.invoke(`custom_${type}_archive`, {
              recordId: id,
              expectedRevision: (await read(type, id)).revision,
            }),
          );

        // Ruling (2): the lock starts when the record passes its post step,
        // whether or not any amount posted. Kept 0, Forfeit posts nothing,
        // then an edit to 150 is refused; the books and the deposit agree.
        const zero = await depositIn(COMPANY, '0');
        assert.equal(await stepOf('deposit_action_forfeit', zero), 'succeeded');
        assert.equal((await entries(pool, zero)).length, 0);
        assert.match(
          await edit('deposit', zero, { [field('deposit_kept')]: '150' }),
          sentence,
          'a record posted with nothing was edited to post something',
        );
        assert.equal(
          (await read('deposit', zero)).values[field('deposit_kept')],
          '0.00',
        );
        // POSTING-RULES-3 (review B1): only the lock answers this one. The
        // record holds no entry, so the kernel's held-entry guard is silent,
        // and a move is not a field write, so the freeze is silent too.
        assert.match(
          await stepOf('deposit_action_recheck', zero),
          /MODULE_POSTING_RULE_REFUSED.*Only its reverse step takes it out of its posted state/su,
          'a record posted with nothing left its posted state by another step',
        );
        assert.equal((await entries(pool, zero)).length, 0);
        // The reverse step lifts it: then the edit goes through.
        assert.equal(await stepOf('deposit_action_restore', zero), 'succeeded');
        assert.equal(
          await edit('deposit', zero, { [field('deposit_kept')]: '150' }),
          'succeeded',
        );

        // Header archive of a posted record (the press).
        const kept = await depositIn(COMPANY, '150');
        assert.equal(await stepOf('deposit_action_forfeit', kept), 'succeeded');
        assert.match(
          await archive('deposit', kept),
          sentence,
          'a posted record was archived',
        );
        assert.equal((await read('deposit', kept)).archived, false);
        assert.equal((await entries(pool, kept)).length, 1);

        // Line create and line edit of a posted record through the press: the
        // lock refuses them before the line table's own header guard.
        const transfer = randomUUID();
        assert.equal(
          await outcome(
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
          ),
          'succeeded',
        );
        const transferLines = [randomUUID(), randomUUID()].sort();
        for (const [index, id] of transferLines.entries())
          assert.equal(
            await outcome(addLine(transfer, id, index + 1, '10')),
            'succeeded',
          );
        revisions.set(
          transfer,
          (await read('cost_transfer', transfer)).revision,
        );
        assert.equal(
          await stepOf('cost_transfer_action_approve', transfer),
          'succeeded',
        );
        assert.match(
          await outcome(addLine(transfer, randomUUID(), 3, '5')),
          sentence,
          'a line was added to a posted record',
        );
        assert.match(
          await outcome(
            world.invoke('custom_cost_transfer_lines_update', {
              recordId: transferLines[0]!,
              expectedRevision: (
                await read('cost_transfer_lines', transferLines[0]!)
              ).revision,
              patch: { [transferLine('amount')]: '99' },
            }),
          ),
          sentence,
          'a line of a posted record was edited',
        );
        assert.equal((await entries(pool, transfer)).length, 1);

        // Progress source writes (third review R1 (a)): an Order's lines are
        // counted by a Usage, so its line edits and archives and its own
        // archive are deferred until after the receipt. Each is refused on
        // the row as it will be written; nothing is written.
        const order = randomUUID();
        await world.invoke('custom_order_create', {
          recordId: order,
          legalEntityId: COMPANY,
          values: {
            [orderField('name')]: 'Order',
            [orderField('currency')]: 'CAD',
            [orderField('order_date')]: '2026-12-12',
          },
          relations: {},
        });
        const orderLines = [randomUUID(), randomUUID()].sort();
        for (const [index, id] of orderLines.entries())
          assert.equal(
            await outcome(
              world.invoke('custom_order_lines_create', {
                recordId: id,
                legalEntityId: COMPANY,
                values: {
                  [orderLine('line_number')]: String(index + 1),
                  [orderLine('amount')]: index === 0 ? '40' : '60',
                  [orderLine('ordered')]: '5',
                  [orderLine('unit')]: 'ea',
                },
                relations: { [ORDER_LINES_PARENT]: order },
              }),
            ),
            'succeeded',
          );
        revisions.set(order, (await read('order', order)).revision);
        assert.equal(await stepOf('order_action_approve', order), 'succeeded');
        const orderEntries = await entries(pool, order);
        assert.equal(orderEntries.length, 1);
        const lineBefore = await read('order_lines', orderLines[0]!);
        assert.match(
          await outcome(
            world.invoke('custom_order_lines_update', {
              recordId: orderLines[0]!,
              expectedRevision: lineBefore.revision,
              patch: { [orderLine('amount')]: '10' },
            }),
          ),
          sentence,
          'a progress source line of a posted record was edited',
        );
        assert.match(
          await archive('order_lines', orderLines[1]!),
          sentence,
          'a progress source line of a posted record was archived',
        );
        assert.match(
          await archive('order', order),
          sentence,
          'a posted record with progress source lines was archived',
        );
        const lineAfter = await read('order_lines', orderLines[0]!);
        assert.deepEqual(
          [lineAfter.revision, lineAfter.values[orderLine('amount')]],
          [lineBefore.revision, '40.00'],
        );
        assert.equal(
          (await read('order_lines', orderLines[1]!)).archived,
          false,
        );
        assert.equal((await read('order', order)).archived, false);
        assert.equal((await entries(pool, order)).length, 1);
      },
    );
  },
);

test(
  'BOOKS-WORDS-1: a step that books in a company without books is refused, and only who sets up the books reads of them',
  { timeout: 600_000 },
  () =>
    withBooks('rule-words', [forfeitMember], async (books) => {
      const { pool, second, depositIn, stepOf } = books;
      const [designated, bare] = [
        await depositIn(COMPANY, '150'),
        await depositIn(second, '150'),
      ];
      const firstDay = (day: string | null) =>
        setClosedThroughAsOwner(
          pool,
          'UPDATE platform.ledger_companies SET books_start=$1',
          [day],
        );
      // This world runs without the acts of the ledger, so nobody holds the
      // right to set up books until it is given here, to every role.
      await pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT tenant_id,environment_id,role_id,'northstar.ledger:permission.books_configure','northstar.ledger:capability.books'
             FROM platform.current_policy_roles`,
      );
      const press = (record: string) =>
        stepOf('deposit_action_forfeit', record);
      const refused = 'MODULE_POSTING_RULE_REFUSED ';
      await firstDay(null);
      assert.equal(
        await press(designated),
        `${refused}The company's books have not started: set the books start before taking this step.`,
      );
      await pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
          WHERE permission_id='northstar.ledger:permission.books_configure'`,
      );
      // Also where no account is designated, which the kernel finds first.
      for (const record of [designated, bare])
        assert.equal(
          await press(record),
          `${refused}This step cannot be done in this company yet. Ask who set it up.`,
        );
      // Once there is a first day, what is missing is told to whoever presses.
      await firstDay('2026-01-01');
      assert.match(await press(bare), /no active account for/u);
      assert.equal(await press(designated), 'succeeded');
    }),
);
