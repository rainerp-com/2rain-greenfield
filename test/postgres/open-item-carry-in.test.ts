// postgres-suite: postgres-420 (estimate 178 s)
/**
 * OO-1 CARRYIN-KERNEL (OPENING-OPEN-ITEMS note §3-§6, design read amendments
 * 1-10): the SQL kernel of the carry-in, on the tenant-declared fee note and
 * receipt (no first-party type). The executor is OO-2b's, so each carry-in
 * here is the executor's transaction written by hand: the record is made open
 * with the legacy number and the outstanding amount, the carry-in grant is
 * consumed, and `platform.open_item_carry_in` posts. The grant's receipt
 * check (a trust invocation row, the gateway's) is switched off in this
 * database only; every other deferred check runs. Issue, apply and void go
 * through the real executors. Books start 2026-01-15, so C = 2026-01-14.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool, PoolClient } from 'pg';
import { escapeIdentifier } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { adoptByHand } from '../helpers/adopt-by-hand.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  CARRY_IN_NOTE,
  CARRY_IN_RECEIPT,
  NOTE,
  NOTE_ORIGINAL_GROSS,
  openItemApplication,
  RECEIPT,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const CARRY_IN_CAPABILITY = 'northstar.openitem:capability.open_item_carry_in';
const C = '2026-01-14';
const role = (name: string) => `northstar.ledger:role.${name}`;
const ns = 'northstar.app:';

test('OO-1 the carry-in kernel', { timeout: 1_800_000 }, async (t) => {
  await withEphemeralPostgres(
    'open-item-carry-in',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const tenantSlug = 'open-item-carry-in';
      const runtime = await createComposedApplicationRuntime({
        capabilityOperationExecutorFactories: [
          INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
          RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
          ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
        ],
        compiledApplication: openItemApplication({
          posting: true,
          carryIn: 'originalGross',
          carryInReceipt: true,
        }),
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
        const ctx = (
          await pool.query<{
            tenant: string;
            environment: string;
            release: string;
          }>(
            'SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
            [tenantSlug],
          )
        ).rows[0]!;
        const scope = [ctx.tenant, ctx.environment];
        await pool.query(
          'ALTER TABLE platform.open_item_approval_grants DISABLE TRIGGER open_item_approval_grants_receipt',
        );
        const party = randomUUID();
        const supplier = randomUUID();
        const second = randomUUID();
        const third = randomUUID();
        const ok = async (pending: ReturnType<typeof world.invoke>) => {
          const result = await pending.catch((error: unknown) => {
            throw new Error(
              `${String(error)}; cause: ${String((error as { cause?: { message?: string } }).cause?.message ?? (error as { cause?: unknown }).cause)}`,
            );
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return result;
        };
        const resultOf = (pending: Promise<unknown>) =>
          pending.then(
            (result) =>
              result === undefined ||
              (result as { outcome?: string }).outcome === 'succeeded'
                ? 'succeeded'
                : JSON.stringify(result),
            (error: unknown) => String(error),
          );
        for (const [id, name] of [
          [party, 'Customer'],
          [supplier, 'Other customer'],
        ] as const)
          await ok(
            world.invoke('custom_account_create', {
              recordId: id,
              values: { [`${ns}field.custom_account_name`]: name },
              relations: {},
            }),
          );
        for (const [recordId, name, code] of [
          [second, 'Second company', 'OO1B'],
          [third, 'Third company', 'OO1D'],
        ] as const)
          await ok(
            world.invoke('legal_entity_create', {
              recordId,
              relations: {},
              values: {
                [`${ns}field.legal_entity_name`]: name,
                [`${ns}field.legal_entity_code`]: code,
                [`${ns}field.legal_entity_is_default`]: false,
                [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
              },
            }),
          );
        const accounts = new Map<string, string>();
        for (const [company, start] of [
          [COMPANY, '2026-01-15'],
          [second, null],
          [third, '2026-01-15'],
        ] as const) {
          await pool.query(
            'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)',
            [...scope, company, start],
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            [...scope, company],
          );
          for (const [code, kind] of [
            ['1100', 'receivable'],
            ['1050', 'undeposited_funds'],
            ['4000', 'revenue'],
            ['3900', 'opening_balance'],
            ['2350', 'customer_credit'],
          ] as const) {
            const id = randomUUID();
            accounts.set(`${company}:${kind}`, id);
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)',
              [...scope, company, id, code, role(kind)],
            );
          }
        }
        const account = (company: string, kind: string) =>
          accounts.get(`${company}:${kind}`)!;

        // The storage and binding the kernel reads, read the same way.
        const projection = async (
          family: string,
          release = ctx.release,
          tenant = scope,
          db: Pool = pool,
        ) =>
          (
            await db.query<{ p: Record<string, unknown> }>(
              "SELECT set_config('north_star.tenant_id',$3,false),set_config('north_star.environment_id',$4,false),north_star_internal.ledger_release_projection($1,$2) AS p",
              [
                release,
                `northstar.compiler:projection-family.${family}`,
                ...tenant,
              ],
            )
          ).rows[0]!.p;
        const storage = (await projection('storage-target')) as {
          entities: {
            entityId: string;
            physicalTableName: string;
            columns: { canonicalFieldId: string; physicalName: string }[];
          }[];
        };
        const catalog = (await projection('operation-catalog')) as {
          operations: {
            operationId: string;
            openItem?: {
              item: Record<string, string> & {
                states: Record<string, string>;
              };
            };
          }[];
        };
        // The tenant the helpers below act in (the payable tenant swaps in once).
        let active = {
          scope,
          release: ctx.release,
          world,
          storage,
          catalog,
          pool,
        };
        const layout = (entityId: string, operationId: string) => {
          const entity = active.storage.entities.find(
            (e) => e.entityId === entityId,
          )!;
          const item = active.catalog.operations.find(
            (o) => o.operationId === operationId,
          )!.openItem!.item;
          const column = (fieldId: string) =>
            escapeIdentifier(
              entity.columns.find((c) => c.canonicalFieldId === fieldId)!
                .physicalName,
            );
          return { table: entity.physicalTableName, item, column };
        };
        const kinds = {
          fee_note: { entity: NOTE, operation: CARRY_IN_NOTE },
          receipt: { entity: RECEIPT, operation: CARRY_IN_RECEIPT },
        } as const;

        /** A draft fee note or receipt (no lines), through the generic create. */
        const draft = async (
          kind: keyof typeof kinds,
          options: {
            company?: string | undefined;
            day?: string | undefined;
            amount?: string | undefined;
            counterparty?: string | undefined;
          } = {},
        ) => {
          const recordId = randomUUID();
          const field = (suffix: string) =>
            `${ns}field.custom_${kind}_${suffix}`;
          await ok(
            active.world.invoke(`custom_${kind}_create`, {
              recordId,
              legalEntityId: options.company ?? COMPANY,
              values: {
                [field('name')]: 'Old item',
                [field('currency')]: 'CAD',
                [field('document_date')]: options.day ?? '2025-11-20',
                ...(kind === 'receipt' && {
                  [field('amount')]: options.amount ?? '0',
                }),
              },
              relations: {
                [`${ns}relation.custom_${kind}_account`]:
                  options.counterparty ?? party,
              },
            }),
          );
          return recordId;
        };

        interface CarryIn {
          kind?: keyof typeof kinds;
          company?: string;
          legacy?: string;
          amount: string;
          confirmed?: string;
          gross?: string;
          day?: string;
          sourceKey?: string;
          counterparty?: string;
          mode?: 'create' | 'adopt';
          /** The mode the grant names, when it differs from the record's set-up. */
          grantMode?: string;
          /** A create whose stored total differs from its balance. */
          total?: string;
          /** The draft has one line before it is carried. */
          line?: boolean;
          recordId?: string;
          /** The grant input's own extra keys (company wall red). */
          extra?: Record<string, unknown>;
          client?: PoolClient;
          /** Runs in the carry-in transaction before the kernel call. */
          prepare?: (client: PoolClient, recordId: string) => Promise<void>;
          beforeCommit?: (client: PoolClient) => Promise<void>;
        }
        /**
         * The executor's carry-in transaction, by hand: make the record
         * open with the old facts (create) or touch it (adopt), consume
         * one carry-in grant, post. Returns the record ID.
         */
        const carry = async (input: CarryIn) => {
          const kind = input.kind ?? 'fee_note';
          const mode = input.mode ?? 'create';
          const recordId =
            input.recordId ??
            (await draft(kind, {
              company: input.company,
              day: input.day,
              counterparty: input.counterparty,
            }));
          const { table, item, column } = layout(
            kinds[kind].entity,
            kinds[kind].operation,
          );
          if (input.line)
            await ok(
              active.world.invoke('custom_fee_note_lines_create', {
                recordId: randomUUID(),
                legalEntityId: input.company ?? COMPANY,
                values: {
                  [`${ns}field.custom_fee_note_lines_line_number`]: '1',
                  [`${ns}field.custom_fee_note_lines_amount`]: '5',
                  [`${ns}field.custom_fee_note_lines_item`]: role('revenue'),
                },
                relations: {
                  [`${ns}relation.custom_fee_note_lines_parent`]: recordId,
                },
              }),
            );
          const client = input.client ?? (await active.pool.connect());
          try {
            await client.query('BEGIN');
            const principal = randomUUID();
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [...active.scope, principal],
            );
            const revision = (
              await client.query<{ revision: string }>(
                `UPDATE north_star_module.${escapeIdentifier(table)} SET revision=revision+1${
                  mode === 'create'
                    ? `,${column(item.stateFieldId!)}=$4,${column(item.numberFieldId!)}=$5,${column(item.totalFieldId!)}=$6::numeric,${column(item.subtotalFieldId!)}=$6::numeric,${column(item.balanceFieldId!)}=$6::numeric,${column(item.appliedFieldId!)}=0${
                        input.gross === undefined
                          ? ''
                          : `,${column(NOTE_ORIGINAL_GROSS)}=$7::numeric`
                      }`
                    : ''
                } WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL RETURNING revision::text`,
                [
                  ...active.scope,
                  recordId,
                  ...(mode === 'create'
                    ? [
                        item.states.open,
                        input.legacy ?? `OLD-${recordId.slice(0, 8)}`,
                        input.amount,
                        ...(input.gross === undefined ? [] : [input.gross]),
                      ]
                    : []),
                ],
              )
            ).rows[0]!.revision;
            if (input.total !== undefined)
              await client.query(
                `UPDATE north_star_module.${escapeIdentifier(table)} SET ${column(item.totalFieldId!)}=$4::numeric WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
                [...active.scope, recordId, input.total],
              );
            const grant = randomUUID();
            await client.query(
              `INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,
                   human_id,release_id,fence,operation_id,request_key,input,channel)
                 VALUES ($1,$2,$3,$4,$5,$5,$6,1,$7,gen_random_uuid(),$8,'UI')`,
              [
                ...active.scope,
                grant,
                CARRY_IN_CAPABILITY,
                principal,
                active.release,
                kinds[kind].operation,
                JSON.stringify({
                  recordId,
                  expectedRevision: Number(revision) - 1,
                  arguments: {
                    mode: input.grantMode ?? mode,
                    outstanding: input.confirmed ?? input.amount,
                    ...(input.sourceKey && { sourceKey: input.sourceKey }),
                  },
                  ...input.extra,
                }),
              ],
            );
            await client.query(
              'UPDATE platform.open_item_approval_grants SET consumed_at=clock_timestamp(),invocation_id=gen_random_uuid(),consumed_xact=pg_current_xact_id() WHERE grant_id=$1',
              [grant],
            );
            await input.prepare?.(client, recordId);
            await client.query(
              'SELECT platform.open_item_carry_in($1,$2,$3,$4)',
              [grant, active.release, kinds[kind].operation, recordId],
            );
            await input.beforeCommit?.(client);
            await client.query('COMMIT');
            return recordId;
          } catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            throw error;
          } finally {
            if (!input.client) client.release();
          }
        };
        const refused = (input: CarryIn) => resultOf(carry(input));

        const lines = async (recordId: string, reason: string) =>
          (
            await active.pool.query<{
              role: string;
              side: string;
              amount: string;
              day: string;
              kind: string;
              company: string;
            }>(
              `SELECT l.role_id AS role,l.side,l.amount::text,x.accounting_date::text AS day,x.entry_kind AS kind,x.company_id AS company
                   FROM platform.ledger_entries x JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3 AND x.reason_code=$4 ORDER BY l.line_number`,
              [...active.scope, recordId, reason],
            )
          ).rows;
        /** Signed balance of the role's accounts in the company through a day, in minor units. */
        const balance = async (
          company: string,
          kind: string,
          through = '9999-12-31',
        ) =>
          (
            await active.pool.query<{ b: string }>(
              `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS b
                   FROM platform.ledger_lines l JOIN platform.ledger_entries x USING(tenant_id,environment_id,entry_id)
                  WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.company_id=$3 AND l.role_id=$4 AND x.accounting_date<=$5`,
              [...active.scope, company, role(kind), through],
            )
          ).rows[0]!.b;
        const entryCount = async () =>
          (
            await active.pool.query<{ n: string }>(
              'SELECT count(*)::text AS n FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2',
              active.scope,
            )
          ).rows[0]!.n;
        const revisionOf = async (kind: keyof typeof kinds, recordId: string) =>
          Number(
            (
              await active.pool.query<{ revision: string }>(
                `SELECT revision::text FROM north_star_module.${escapeIdentifier(layout(kinds[kind].entity, kinds[kind].operation).table)} WHERE record_id=$1`,
                [recordId],
              )
            ).rows[0]!.revision,
          );
        const voidOf = async (kind: keyof typeof kinds, recordId: string) =>
          active.world.invoke(`custom_${kind}_action_void`, {
            recordId,
            expectedRevision: await revisionOf(kind, recordId),
            arguments: {},
          });
        /** A direct writer call, as the kernel's own callers make it. */
        const write = (
          kind: string,
          day: string,
          legs: [string, string, string, number][],
          provenance: Record<string, unknown>,
          company = COMPANY,
        ) =>
          resultOf(
            (async () => {
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                  scope,
                );
                await client.query(
                  'SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,NULL)',
                  [
                    ctx.release,
                    company,
                    kind,
                    JSON.stringify({ civil: day }),
                    'CAD',
                    JSON.stringify(
                      legs.map(([accountId, roleId, side, amount]) => ({
                        accountId,
                        roleId,
                        side,
                        amount,
                      })),
                    ),
                    JSON.stringify({
                      operationReceiptId: randomUUID(),
                      entryOrdinal: 1,
                      ...provenance,
                    }),
                  ],
                );
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            })(),
          );

        await t.test(
          'a carried invoice posts one opening entry dated C against opening balance equity',
          async () => {
            const invoice = await carry({
              legacy: 'INV-71',
              amount: '120.00',
              gross: '150.00',
              sourceKey: 'old:INV-71',
            });
            assert.deepEqual(
              (await lines(invoice, 'openItem.carryIn')).map((l) => [
                l.role,
                l.side,
                l.amount,
                l.day,
                l.kind,
              ]),
              [
                [role('opening_balance'), 'C', '12000', C, 'opening'],
                [role('receivable'), 'D', '12000', C, 'opening'],
              ],
              'a carry-in must post exactly two lines, no tax leg',
            );
            const stored = (
              await pool.query(
                'SELECT mode,legacy_number,outstanding::text,legacy_gross::text,document_date::text,source_key FROM platform.open_item_carry_ins WHERE record_id=$1',
                [invoice],
              )
            ).rows;
            assert.deepEqual(stored, [
              {
                mode: 'create',
                legacy_number: 'INV-71',
                outstanding: '12000',
                legacy_gross: '15000',
                document_date: '2025-11-20',
                source_key: 'old:INV-71',
              },
            ]);
            // Credit side: an unapplied customer payment.
            const payment = await carry({
              kind: 'receipt',
              legacy: 'PMT-9',
              amount: '25.00',
            });
            assert.deepEqual(
              (await lines(payment, 'openItem.carryIn')).map((l) => [
                l.role,
                l.side,
                l.amount,
              ]),
              [
                [role('opening_balance'), 'D', '2500'],
                [role('receivable'), 'C', '2500'],
              ].sort((a, b) => (a[0]! < b[0]! ? -1 : 1)),
            );
            assert.equal(await balance(COMPANY, 'receivable', C), '9500');
            // Exact money: the largest safe amount persists to the cent.
            const big = await carry({
              legacy: 'INV-BIG',
              amount: '90071992547409.93',
            });
            assert.equal(
              (await lines(big, 'openItem.carryIn'))[0]!.amount,
              '9007199254740993',
            );
          },
        );

        await t.test(
          'refusals leave no record, entry or carry-in',
          async () => {
            const before = await entryCount();
            for (const [input, expected] of [
              [{ amount: '120.005' }, /openItemCarryIn\.amountMismatch/u],
              [{ amount: '0' }, /amountNotPositive/u],
              [{ amount: '160.00', gross: '150.00' }, /exceedsGross/u],
              [{ amount: '10.00', day: '2026-01-15' }, /dateNotBeforeStart/u],
              [{ amount: '10.00', confirmed: '10.01' }, /amountMismatch/u],
              [{ legacy: 'inv-71', amount: '1.00' }, /legacyNumberTaken/u],
              [{ amount: '1.00', sourceKey: 'old:INV-71' }, /sourceKeyTaken/u],
              // Finding 4: a trailing space is not another invoice.
              [{ legacy: 'INV-71 ', amount: '1.00' }, /legacyNumberTaken/u],
              [{ legacy: 'X'.repeat(121), amount: '1.00' }, /numberTooLong/u],
              [{ amount: '1.00', sourceKey: '   ' }, /sourceKeyInvalid/u],
              [{ amount: '1.00', grantMode: 'replace' }, /modeInvalid/u],
              // A create's total is its balance (D2).
              [{ amount: '10.00', total: '15.00' }, /figuresInvalid/u],
              // A carried item has no lines.
              [{ amount: '5.00', line: true }, /linesRefused/u],
            ] as const)
              assert.match(
                await refused(input),
                expected,
                JSON.stringify(input),
              );
            assert.equal(await entryCount(), before);
          },
        );

        await t.test(
          'the writer admits a control account on an opening entry only for a carry-in, dated C, against opening equity',
          async () => {
            const before = await entryCount();
            const ar = account(COMPANY, 'receivable');
            const equity = account(COMPANY, 'opening_balance');
            // Red 2: an opening draft (no carry-in) on the AR account.
            assert.match(
              await write(
                'opening',
                C,
                [
                  [ar, role('receivable'), 'D', 500],
                  [equity, role('opening_balance'), 'C', 500],
                ],
                {},
              ),
              /ledger\.controlRoleRefused/u,
              'an opening draft touched the receivable control account',
            );
            // Amendment 10: a customer-subledger account that is not the receivable.
            assert.match(
              await write(
                'opening',
                C,
                [
                  [
                    account(COMPANY, 'customer_credit'),
                    role('customer_credit'),
                    'C',
                    500,
                  ],
                  [equity, role('opening_balance'), 'D', 500],
                ],
                {
                  reasonCode: 'openItem.carryIn',
                  sourceTypeId: NOTE,
                  recordId: randomUUID(),
                },
              ),
              /ledger\.controlRoleRefused/u,
              'a carry-in touched a control account whose role is not receivable or payable',
            );
            assert.match(
              await write(
                'opening',
                C,
                [
                  [ar, role('receivable'), 'D', 500],
                  [account(COMPANY, 'revenue'), role('revenue'), 'C', 500],
                ],
                {
                  reasonCode: 'openItem.carryIn',
                  sourceTypeId: NOTE,
                  recordId: randomUUID(),
                },
              ),
              /ledger\.carryInCounterRefused/u,
              'a carry-in counted revenue a second time',
            );
            // Red 3: an opening entry dated other than C.
            assert.match(
              await write(
                'opening',
                '2025-03-01',
                [
                  [account(COMPANY, 'revenue'), role('revenue'), 'D', 500],
                  [equity, role('opening_balance'), 'C', 500],
                ],
                {},
              ),
              /ledger\.openingDateRefused/u,
              'an opening entry posted on a day other than C',
            );
            assert.equal(await entryCount(), before);
          },
        );

        await t.test(
          'the series keeps issuing after a refused colliding carry-in',
          async () => {
            const issued = await draft('fee_note', { day: '2026-02-02' });
            assert.match(
              await refused({ legacy: 'fn-000001', amount: '5.00' }),
              /openItemCarryIn\.numberInSeriesRange: 1/u,
              'a carry-in took a number the series will issue',
            );
            const { column, table, item } = layout(NOTE, CARRY_IN_NOTE);
            // The series still issues FN-000001 to the next ordinary issue.
            const line = randomUUID();
            await ok(
              world.invoke('custom_fee_note_lines_create', {
                recordId: line,
                legalEntityId: COMPANY,
                values: {
                  [`${ns}field.custom_fee_note_lines_line_number`]: '1',
                  [`${ns}field.custom_fee_note_lines_amount`]: '5',
                  [`${ns}field.custom_fee_note_lines_item`]: role('revenue'),
                },
                relations: {
                  [`${ns}relation.custom_fee_note_lines_parent`]: issued,
                },
              }),
            );
            await ok(
              world.invoke('custom_fee_note_action_issue', {
                recordId: issued,
                expectedRevision: 1,
                arguments: {
                  total: '5',
                  postingDigest: (
                    await previewPosting(
                      pool,
                      world,
                      'custom_fee_note_action_issue',
                      issued,
                    )
                  ).postingDigest,
                  lineSetDigest: openItemLineSetDigest([
                    { recordId: line, revision: 1 },
                  ]),
                },
              }),
            );
            assert.equal(
              (
                await pool.query<{ n: string }>(
                  `SELECT ${column(item.numberFieldId!)} AS n FROM north_star_module.${escapeIdentifier(table)} WHERE record_id=$1`,
                  [issued],
                )
              ).rows[0]!.n,
              'FN-000001',
            );
            assert.match(
              await refused({ legacy: 'FN-000001', amount: '5.00' }),
              /openItemCarryIn\.legacyNumberTaken/u,
            );
            // Not the series' own shape: carried.
            await carry({ legacy: 'FN-01', amount: '5.00' });
            // An issued, posted item is neither created again nor adopted.
            assert.match(
              await resultOf(
                adoptByHand(pool, ctx, COMPANY, [[[NOTE, issued]]]),
              ),
              /openItemAdopt\.alreadyIn/u,
            );
            assert.match(
              await refused({
                recordId: issued,
                mode: 'adopt',
                grantMode: 'create',
                amount: '5.00',
              }),
              /openItemCarryIn\.modeInvalid/u,
            );
          },
        );

        await t.test(
          'a pre-seal void mirrors the carry-in as an opening entry dated C, once',
          async () => {
            const kept = await carry({ legacy: 'INV-120', amount: '120.00' });
            const wrong = await carry({
              legacy: 'INV-80',
              amount: '80.00',
              sourceKey: 'old:INV-80',
            });
            const atC = BigInt(await balance(COMPANY, 'receivable', C));
            await ok(voidOf('fee_note', wrong));
            assert.deepEqual(
              (await lines(wrong, 'openItem.carryInVoid')).map((l) => [
                l.role,
                l.side,
                l.amount,
                l.day,
                l.kind,
              ]),
              [
                [role('opening_balance'), 'D', '8000', C, 'opening'],
                [role('receivable'), 'C', '8000', C, 'opening'],
              ],
              'a pre-seal void was not the opening mirror dated C',
            );
            assert.equal(
              BigInt(await balance(COMPANY, 'receivable', C)),
              atC - 8000n,
            );
            const before = await entryCount();
            assert.notEqual(
              await resultOf(voidOf('fee_note', wrong)),
              'succeeded',
            );
            assert.equal(await entryCount(), before, 'a second void posted');
            // Ruling 5: the pre-seal void released the number and the source key.
            await carry({
              legacy: 'INV-80',
              amount: '800.00',
              sourceKey: 'old:INV-80',
            }).catch((error: unknown) =>
              assert.fail(
                `a corrected carry-in could not be re-entered after its pre-seal void: ${String(error)}`,
              ),
            );
            assert.ok(kept);
          },
        );

        await t.test(
          'the stranded payment: an unposted end applies only to unposted ends until it is carried in',
          async () => {
            // No books start: the invoice and an early receipt dispose booksNotStarted.
            const issue = async (
              kind: 'fee_note' | 'receipt',
              day: string,
              amount: string,
            ) => {
              const recordId = await draft(kind, {
                company: second,
                day,
                amount,
              });
              const lineSet: { recordId: string; revision: number }[] = [];
              if (kind === 'fee_note') {
                const line = randomUUID();
                await ok(
                  world.invoke('custom_fee_note_lines_create', {
                    recordId: line,
                    legalEntityId: second,
                    values: {
                      [`${ns}field.custom_fee_note_lines_line_number`]: '1',
                      [`${ns}field.custom_fee_note_lines_amount`]: amount,
                      [`${ns}field.custom_fee_note_lines_item`]:
                        role('revenue'),
                    },
                    relations: {
                      [`${ns}relation.custom_fee_note_lines_parent`]: recordId,
                    },
                  }),
                );
                lineSet.push({ recordId: line, revision: 1 });
              }
              await ok(
                world.invoke(`custom_${kind}_action_issue`, {
                  recordId,
                  expectedRevision: 1,
                  arguments: {
                    total: amount,
                    postingDigest: (
                      await previewPosting(
                        pool,
                        world,
                        `custom_${kind}_action_issue`,
                        recordId,
                        second,
                      )
                    ).postingDigest,
                    ...(kind === 'fee_note' && {
                      lineSetDigest: openItemLineSetDigest(lineSet),
                    }),
                  },
                }),
              );
              return recordId;
            };
            const apply = async (
              payment: string,
              target: string,
              amount: string,
            ) =>
              resultOf(
                world.invoke('custom_receipt_application_create', {
                  recordId: payment,
                  expectedRevision: await revisionOf('receipt', payment),
                  arguments: {
                    lines: [{ applicationId: randomUUID(), target, amount }],
                  },
                }),
              );
            const invoice = await issue('fee_note', '2025-12-01', '100');
            const early = await issue('receipt', '2025-12-10', '40');
            // Amendment 8: a stranded invoice with a live assessment that found no
            // tax, and one with 0.50 of tax inside.
            const assessed = await issue('fee_note', '2025-12-05', '10');
            const taxed = await issue('fee_note', '2025-12-06', '10');
            for (const [record, tax] of [
              [assessed, '0'],
              [taxed, '0.50'],
            ])
              await pool.query(
                `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,
                 record_id,invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
               VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,gen_random_uuid(),'output','charge','CAD','2025-12-05','documentDate',2,10-$6::numeric,$6::numeric,10)`,
                [...scope, second, NOTE, record, tax],
              );
            await pool.query(
              "UPDATE platform.ledger_companies SET books_start='2026-01-15' WHERE company_id=$1",
              [second],
            );
            const later = await issue('receipt', '2026-02-01', '30');
            // Red 6: a posted payment on a booksNotStarted invoice refuses by name.
            assert.match(
              await apply(later, invoice, '30.00'),
              /openItemPost\.carryInRequired/u,
              'a posted payment applied to an invoice that never posted',
            );
            // Two unposted ends keep applying (amendment 7, the other way).
            assert.equal(
              await apply(early, invoice, '40.00'),
              'succeeded',
              'two ends that never posted stopped applying',
            );
            // ADOPT-1: what is left on it, 60.00, is no way in any more.
            assert.match(
              await refused({
                mode: 'adopt',
                recordId: invoice,
                amount: '60.00',
              }),
              /openItemCarryIn\.modeInvalid/u,
              'a paper still enters with what is left on it',
            );
            // BOOKS-START-1: the list of what is in no books, for who may set
            // up the books of this company.
            const bookkeeper = randomUUID();
            const bookkeeping = randomUUID();
            for (const [sql, values] of [
              [
                "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'start_reader')",
                [bookkeeping],
              ],
              [
                "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,'northstar.ledger:permission.books_configure','northstar.ledger:capability.books')",
                [bookkeeping],
              ],
              [
                'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
                [bookkeeper, bookkeeping, second],
              ],
            ] as const)
              await pool.query(sql, [...scope, ...values]);
            const inNoBooks = async () => {
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [...scope, bookkeeper],
                );
                const { rows } = await client.query<{ record: string }>(
                  "SELECT record FROM north_star_internal.ledger_start_stands($1) WHERE what='issued'",
                  [second],
                );
                return rows.map(({ record }) => record).sort();
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            };
            assert.deepEqual(
              await inNoBooks(),
              [invoice, early, assessed, taxed].sort(),
              'a paper issued before the books is not listed',
            );
            await adoptByHand(pool, ctx, second, [
              [
                [NOTE, invoice],
                [RECEIPT, early],
              ],
            ]);
            assert.deepEqual(
              await inNoBooks(),
              [assessed, taxed].sort(),
              'a paper that was brought in is still listed as in no books',
            );
            assert.deepEqual(
              (await lines(invoice, 'openItem.carryIn')).map((l) => [
                l.role,
                l.side,
                l.amount,
                l.day,
              ]),
              [
                [role('opening_balance'), 'C', '10000', C],
                [role('receivable'), 'D', '10000', C],
              ].sort((a, b) => (a[0]! < b[0]! ? -1 : 1)),
            );
            assert.equal(await apply(later, invoice, '30.00'), 'succeeded');
            // AR = aging: 100.00 and 40.00 entered whole, 30.00 paid since.
            assert.equal(await balance(second, 'receivable'), '3000');
            // Finding 2: a second carry-in of one record refuses by name, before the writer.
            const bill = {
              company: second,
              legacy: 'INV-TWICE',
              amount: '30.00',
            };
            const twice = await carry(bill);
            const before = await entryCount();
            assert.match(
              await refused({ ...bill, recordId: twice }),
              /openItemCarryIn\.alreadyCarried/u,
              'a second carry-in of one record was not refused by name',
            );
            assert.equal(await entryCount(), before);
            assert.match(
              await resultOf(adoptByHand(pool, ctx, second, [[[NOTE, taxed]]])),
              /openItemAdopt\.taxInside/u,
              'a paper with sales tax inside entered the books',
            );
            // Amendment 8: the adopted invoice's void withdraws its assessment, posts no tax leg.
            await adoptByHand(pool, ctx, second, [[[NOTE, assessed]]]);
            await ok(voidOf('fee_note', assessed));
            assert.deepEqual(
              (await lines(assessed, 'openItem.carryInVoid')).map((l) => [
                l.role,
                l.side,
                l.amount,
              ]),
              [
                [role('opening_balance'), 'D', '1000'],
                [role('receivable'), 'C', '1000'],
              ],
              'an adopted pre-seal void was not the opening mirror dated C',
            );
            assert.equal(
              (
                await pool.query(
                  `SELECT 1 FROM platform.document_tax_assessments a WHERE a.record_id=$1 AND NOT EXISTS
                     (SELECT FROM platform.document_tax_withdrawals w WHERE w.assessment_id=a.assessment_id)`,
                  [assessed],
                )
              ).rowCount,
              0,
              'an adopted invoice voided with its tax assessment still live',
            );
          },
        );

        await t.test(
          'the company is the stored record’s, never the input’s',
          async () => {
            await pool.query(
              "UPDATE platform.ledger_companies SET books_start='2026-01-15' WHERE company_id=$1 AND books_start IS NULL",
              [second],
            );
            const before = await balance(COMPANY, 'receivable');
            const record = await carry({
              company: second,
              legacy: 'B-7',
              amount: '7.00',
              extra: { legalEntityId: COMPANY, company: COMPANY },
            });
            const posted = await lines(record, 'openItem.carryIn');
            assert.ok(
              posted.length === 2 && posted.every((l) => l.company === second),
              'a carry-in posted into the company the input named',
            );
            assert.equal(await balance(COMPANY, 'receivable'), before);
          },
        );

        await t.test(
          'lines of a retired draft do not block a local bill of the same ID',
          async () => {
            const retired = await draft('fee_note', { company: second });
            assert.match(
              await refused({
                company: second,
                recordId: retired,
                line: true,
                amount: '5.00',
              }),
              /linesRefused/u,
            );
            const local = await draft('fee_note');
            const t = escapeIdentifier(layout(NOTE, CARRY_IN_NOTE).table);
            // Leave the other company's old line on its retired parent.
            await pool.query(
              `UPDATE north_star_module.${t} SET archived_at=clock_timestamp() WHERE legal_entity_id=$1 AND record_id=$2`,
              [second, retired],
            );
            await pool.query(
              `UPDATE north_star_module.${t} SET record_id=$1 WHERE legal_entity_id=$2 AND record_id=$3`,
              [retired, COMPANY, local],
            );
            const record = await carry({
              recordId: retired,
              legacy: 'LOCAL-ALONE',
              amount: '7.00',
            });
            const posted = await lines(record, 'openItem.carryIn');
            assert.equal(posted.length, 2);
            assert.ok(posted.every((l) => l.company === COMPANY));
          },
        );

        await t.test(
          'concurrent carry-ins of one source key make one item and one entry',
          async () => {
            const before = await entryCount();
            const first = await pool.connect();
            const other = await pool.connect();
            try {
              let release!: () => void;
              const held = new Promise<void>((resolve) => {
                release = resolve;
              });
              const a = carry({
                legacy: 'INV-900',
                amount: '90.00',
                sourceKey: 'old:INV-900',
                client: first,
                beforeCommit: () => held,
              });
              await new Promise((resolve) => setTimeout(resolve, 300));
              const b = resultOf(
                carry({
                  legacy: 'INV-900-B',
                  amount: '90.00',
                  sourceKey: 'old:INV-900',
                  client: other,
                }),
              );
              await new Promise((resolve) => setTimeout(resolve, 300));
              release();
              await a;
              assert.match(
                await b,
                /openItemCarryIn\.sourceKeyTaken/u,
                'two carry-ins took one source key',
              );
            } finally {
              first.release();
              other.release();
            }
            assert.equal(Number(await entryCount()), Number(before) + 1);
            assert.equal(
              (
                await pool.query(
                  "SELECT 1 FROM platform.open_item_carry_ins WHERE source_key='old:INV-900'",
                )
              ).rowCount,
              1,
            );
          },
        );

        await t.test(
          'the first day stays while a paper that was carried in stands, also when two come to nothing together',
          async () => {
            const invoice = await carry({ company: third, amount: '100.00' });
            const credit = await carry({
              kind: 'receipt',
              company: third,
              amount: '100.00',
            });
            for (const kind of ['receivable', 'opening_balance'])
              assert.equal(await balance(third, kind), '0');
            const to = async (day: string | null) => {
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                  scope,
                );
                await client.query(
                  'SELECT north_star_internal.ledger_set_books_start($1,$2)',
                  [third, day],
                );
                await client.query('COMMIT');
                return 'moved';
              } catch (error) {
                await client.query('ROLLBACK');
                return String(error);
              } finally {
                client.release();
              }
            };
            for (const day of [null, '2026-02-15'])
              assert.match(
                await to(day),
                /ledger\.booksStartLocked/u,
                'the first day went while a carried paper stands',
              );
            await ok(voidOf('fee_note', invoice));
            assert.match(await to(null), /ledger\.booksStartLocked/u);
            await ok(voidOf('receipt', credit));
            assert.equal(await to('2026-02-15'), 'moved');
            assert.equal(await to(null), 'moved');
            for (const kind of ['receivable', 'opening_balance'])
              assert.equal(await balance(third, kind), '0');
          },
        );

        await t.test(
          'after the seal no opening entry posts and nothing dated C posts; a void is dated on or after books start',
          async () => {
            const carried = await carry({ legacy: 'INV-S', amount: '15.00' });
            // Amendment 9: no entry before the cut-over day has come. ADOPT-4: the
            // bill comes in as in a company without books, with a note.
            const entries = await entryCount();
            await pool.query(
              "UPDATE platform.ledger_companies SET books_start='2099-01-15' WHERE company_id=$1",
              [second],
            );
            await carry({ company: second, legacy: 'X-2', amount: '1.00' });
            assert.equal(
              await entryCount(),
              entries,
              'a carry-in posted on a cut-over day still to come',
            );
            await pool.query(
              "UPDATE platform.ledger_companies SET books_start='2026-01-15' WHERE company_id=$1",
              [second],
            );
            const arAtC = await balance(COMPANY, 'receivable', C);
            const before = await entryCount();
            // OO-3 sets this through the seal operation; here by hand.
            await pool.query(
              'UPDATE platform.ledger_companies SET cutover_sealed_at=clock_timestamp(),cutover_seal_grant_id=gen_random_uuid() WHERE company_id=$1',
              [COMPANY],
            );
            assert.match(
              await refused({ legacy: 'INV-LATE', amount: '5.00' }),
              /ledger\.cutoverSealed/u,
              'a carry-in posted after the seal',
            );
            const equity = account(COMPANY, 'opening_balance');
            assert.match(
              await write(
                'opening',
                C,
                [
                  [account(COMPANY, 'revenue'), role('revenue'), 'D', 500],
                  [equity, role('opening_balance'), 'C', 500],
                ],
                {},
              ),
              /ledger\.cutoverSealed/u,
              'an opening entry posted after the seal',
            );
            // Amendment 3: the seal does not move closed-through, and nothing dated C posts.
            assert.match(
              await write(
                'manual',
                C,
                [
                  [account(COMPANY, 'revenue'), role('revenue'), 'D', 500],
                  [equity, role('opening_balance'), 'C', 500],
                ],
                {},
              ),
              /ledger\.beforeBooksStart/u,
            );
            assert.match(
              await write(
                'posting',
                C,
                [
                  [account(COMPANY, 'revenue'), role('revenue'), 'D', 500],
                  [equity, role('opening_balance'), 'C', 500],
                ],
                {
                  reasonCode: 'openItem.issue',
                  sourceTypeId: NOTE,
                  recordId: randomUUID(),
                  sourceHeaderRevision: 2,
                  sourceLineSetVersion: 0,
                  ruleId: 'r',
                  ruleVersion: 1,
                  operationReceiptId: null,
                  entryOrdinal: null,
                },
              ),
              /ledger\.beforeBooksStart/u,
            );
            assert.equal(await entryCount(), before);
            assert.equal(await balance(COMPANY, 'receivable', C), arAtC);
            // A post-seal void is the ordinary posting mirror, dated on or after books start.
            await ok(voidOf('fee_note', carried));
            const mirror = await lines(carried, 'openItem.void');
            assert.deepEqual(
              mirror.map((l) => [l.role, l.side, l.amount, l.kind]),
              [
                [role('opening_balance'), 'D', '1500', 'posting'],
                [role('receivable'), 'C', '1500', 'posting'],
              ],
            );
            assert.ok(
              mirror.every((l) => l.day >= '2026-01-15'),
              `a post-seal void was dated ${mirror[0]?.day}`,
            );
            assert.deepEqual(await lines(carried, 'openItem.carryInVoid'), []);
            assert.equal(
              (
                await pool.query(
                  'SELECT 1 FROM platform.open_item_carry_ins WHERE record_id=$1 AND released_at IS NULL',
                  [carried],
                )
              ).rowCount,
              1,
              'a post-seal void released the legacy number',
            );
            assert.equal(await balance(COMPANY, 'receivable', C), arAtC);
          },
        );

        await t.test(
          'payable: a bill and a supplier credit carry with exact signs, a bill number per supplier',
          async () => {
            // Its own database: a company-owned counterparty changes the shape
            // of storage the first tenant's types already registered.
            await withEphemeralPostgres(
              'open-item-carry-in-payable',
              async ({ connection: link, pool: db }) => {
                const url = `postgresql://${String(link.user)}@${String(link.host)}:${String(link.port)}/${String(link.database)}`;
                const slug = 'open-item-carry-in-payable';
                const payable = await createComposedApplicationRuntime({
                  capabilityOperationExecutorFactories: [
                    INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                    RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                    ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
                  ],
                  compiledApplication: openItemApplication({
                    posting: true,
                    carryIn: true,
                    carryInReceipt: true,
                    payable: true,
                    numberStart: 1000,
                    companyOwnedAccount: true,
                  }),
                  databaseUrl: url,
                  tenantSlug: slug,
                  migrationsDirectory,
                  inventoryScopeProvisioning:
                    COMPOSED_APPLICATION_INVENTORY_SCOPE,
                  localDemoIdentity: true,
                  providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
                  writeInvariants: INVENTORY_WRITE_INVARIANTS,
                });
                const first = active;
                try {
                  await db.query(
                    'ALTER TABLE platform.open_item_approval_grants DISABLE TRIGGER open_item_approval_grants_receipt',
                  );
                  const other = (
                    await db.query<{
                      tenant: string;
                      environment: string;
                      release: string;
                    }>(
                      'SELECT p.tenant_id AS tenant,p.environment_id AS environment,p.release_id AS release FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
                      [slug],
                    )
                  ).rows[0]!;
                  const tenant = [other.tenant, other.environment];
                  await db.query(
                    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2026-01-15')",
                    [...tenant, COMPANY],
                  );
                  await db.query(
                    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
                    [...tenant, COMPANY],
                  );
                  for (const [code, kind] of [
                    ['2000', 'payable'],
                    ['3900', 'opening_balance'],
                  ] as const)
                    await db.query(
                      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
                      [...tenant, COMPANY, code, role(kind)],
                    );
                  const payableWorld = worldOver(
                    payable,
                    String(link.database),
                    url,
                    slug,
                  );
                  active = {
                    scope: tenant,
                    release: other.release,
                    world: payableWorld,
                    storage: (await projection(
                      'storage-target',
                      other.release,
                      tenant,
                      db,
                    )) as typeof storage,
                    catalog: (await projection(
                      'operation-catalog',
                      other.release,
                      tenant,
                      db,
                    )) as typeof catalog,
                    pool: db,
                  };
                  for (const [id, name] of [
                    [party, 'Supplier A'],
                    [supplier, 'Supplier B'],
                  ] as const)
                    await ok(
                      payableWorld.invoke('custom_supplier_create', {
                        recordId: id,
                        legalEntityId: COMPANY,
                        values: { [`${ns}field.custom_supplier_name`]: name },
                        relations: {},
                      }),
                    );
                  const bill = await carry({ legacy: '1001', amount: '70.00' });
                  assert.deepEqual(
                    (await lines(bill, 'openItem.carryIn')).map((l) => [
                      l.role,
                      l.side,
                      l.amount,
                      l.day,
                    ]),
                    [
                      [role('opening_balance'), 'D', '7000', C],
                      [role('payable'), 'C', '7000', C],
                    ],
                    'a carried bill did not credit payables against opening equity',
                  );
                  const credit = await carry({
                    kind: 'receipt',
                    legacy: 'VC-3',
                    amount: '25.00',
                  });
                  assert.deepEqual(
                    (await lines(credit, 'openItem.carryIn')).map((l) => [
                      l.role,
                      l.side,
                      l.amount,
                    ]),
                    [
                      [role('opening_balance'), 'C', '2500'],
                      [role('payable'), 'D', '2500'],
                    ],
                    'a carried supplier credit did not debit payables',
                  );
                  assert.equal(await balance(COMPANY, 'payable', C), '-4500');
                  // Two suppliers may both have sent bill 1001 (amendment 6); one may not twice.
                  await carry({
                    legacy: '1001',
                    amount: '5.00',
                    counterparty: supplier,
                  }).catch((error: unknown) =>
                    assert.fail(
                      `two suppliers could not both carry bill 1001: ${String(error)}`,
                    ),
                  );
                  assert.match(
                    await refused({ legacy: '1001', amount: '5.00' }),
                    /openItemCarryIn\.legacyNumberTaken/u,
                  );
                  // Finding 1: the series starts at 1000, so FN-000071 was never and will never be issued.
                  await carry({ legacy: 'FN-000071', amount: '7.10' }).catch(
                    (error: unknown) =>
                      assert.fail(
                        `an old number below the series start could not be carried: ${String(error)}`,
                      ),
                  );
                  assert.match(
                    await refused({ legacy: 'FN-001000', amount: '1.00' }),
                    /openItemCarryIn\.numberInSeriesRange: 1000/u,
                    'a carry-in took a number the series will issue',
                  );
                  // Claim 8: a counterparty of another company, or archived, is refused.
                  const elsewhere = randomUUID();
                  const foreign = randomUUID();
                  await ok(
                    payableWorld.invoke('legal_entity_create', {
                      recordId: elsewhere,
                      relations: {},
                      values: {
                        [`${ns}field.legal_entity_name`]: 'Elsewhere',
                        [`${ns}field.legal_entity_code`]: 'OO1C',
                        [`${ns}field.legal_entity_is_default`]: false,
                        [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                      },
                    }),
                  );
                  await ok(
                    payableWorld.invoke('custom_supplier_create', {
                      recordId: foreign,
                      legalEntityId: elsewhere,
                      values: {
                        [`${ns}field.custom_supplier_name`]: 'Foreign',
                      },
                      relations: {},
                    }),
                  );
                  let target = foreign;
                  const pointAtTarget = async (
                    client: PoolClient,
                    recordId: string,
                  ) => {
                    const relationColumn = (
                      active.storage as unknown as {
                        relations: {
                          relationId: string;
                          relationColumn: { physicalName: string };
                        }[];
                      }
                    ).relations.find(
                      (r) =>
                        r.relationId ===
                        `${ns}relation.custom_fee_note_account`,
                    )!.relationColumn.physicalName;
                    const table = active.storage.entities.find(
                      (e) => e.entityId === NOTE,
                    )!.physicalTableName;
                    await client.query(
                      'SET LOCAL session_replication_role = replica',
                    );
                    await client.query(
                      `UPDATE north_star_module.${escapeIdentifier(table)} SET ${escapeIdentifier(relationColumn)}=$2 WHERE record_id=$1`,
                      [recordId, target],
                    );
                    await client.query(
                      'SET LOCAL session_replication_role = origin',
                    );
                  };
                  const before = await entryCount();
                  assert.match(
                    await refused({
                      legacy: 'X-9',
                      amount: '9.00',
                      // The stored counterparty is another company's. Storage's company-scoped
                      // foreign key refuses that first; it is bypassed for this one write so the
                      // kernel's own wall is what is observed.
                      prepare: pointAtTarget,
                    }),
                    /openItemCarryIn\.counterpartyUnavailable/u,
                    'a carry-in took another company’s counterparty',
                  );
                  target = supplier;
                  const accountTable = active.storage.entities.find(
                    (e) => e.entityId === `${ns}entity.custom_supplier`,
                  )!.physicalTableName;
                  await db.query(
                    `UPDATE north_star_module.${escapeIdentifier(accountTable)} SET archived_at=clock_timestamp() WHERE record_id=$1 AND tenant_id=$2`,
                    [supplier, tenant[0]],
                  );
                  assert.match(
                    await refused({
                      legacy: 'X-10',
                      amount: '9.00',
                      prepare: pointAtTarget,
                    }),
                    /openItemCarryIn\.counterpartyUnavailable/u,
                  );
                  assert.equal(await entryCount(), before);
                } finally {
                  active = first;
                  await payable.close();
                }
              },
              LINEAGE_INSTALL_VOLUME,
            );
          },
        );
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
