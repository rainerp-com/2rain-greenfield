// postgres-suite: postgres-111 (estimate 443 s)
/**
 * COST-OBJECT-SOURCES-1: a part taken from stock counts on the record it was
 * taken for. An owner-built record type, marked as a cost object, takes its
 * lines from stock with cost and declares `costObjectLink: 'record'`. The
 * take's cost-of-sales line stores the record (at the cost the inventory
 * engine froze), a put back reverses it on the same record, and the record's
 * own panel shows it once, as parts. Without stock accounting nothing posts
 * and the panel counts the part as not included.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool, PoolClient } from 'pg';
import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { costAnswers } from '../../apps/web/src/engine-answers/costing.js';
import { drawnByDefault, knownRows } from '../helpers/record-part-pages.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  draftLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { translateInventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-service.js';
import { activateMapFixtureChange } from '../helpers/planner-map-fixture.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { stockCosts } from '../helpers/stock-cost-world.js';
import { fulfillRequest } from '../helpers/builder-fulfillment.js';
import {
  enrolBuilderBooks,
  withReceiptBooks,
} from '../helpers/builder-stock-books.js';
import {
  firstPartyAuthored,
  migrationsDirectory,
} from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const POSTED = 'northstar.costing:source.posted';
/** The posted part of the margin panel, as the page draws it. */
const drawn = (report: unknown) =>
  drawnByDefault(
    costAnswers({
      record: { values: {}, costObjectProfitAndLoss: report } as never,
      typeLabel: () => undefined,
      linkLabel: () => undefined,
      ownLabel: 'Job',
    }),
  );

const ns = 'northstar.app:';
const source = 'custom_outgoing_requests';
const entity = ns + 'entity.' + source;
const party = ns + 'entity.party';
type Json = Record<string, unknown>;

/** The Builder's "lines take stock with cost" record type, marked as a cost
 * object, whose take records its cost on the record. */
function application(enrolled: boolean) {
  const drafted = CustomizationPatchSchema.parse(
    draftLinkedDocument(
      firstPartyAuthored,
      ns + 'entity.location',
      'Outgoing requests',
      'number',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: party },
        reference: { label: 'Product', target: ns + 'entity.item' },
        stock: 'demandAndTakeWithCost',
      },
    ),
  ) as Json;
  assert.equal(drafted.kind, 'changeSet');
  const members = drafted.patches as Json[];
  const at = members.findIndex((m) => m.kind === 'declareLineStock');
  assert.ok(at > 0, 'the Builder drafted no line stock');
  assert.equal(members[at]!.costing, 'withCost');
  const change = CustomizationPatchSchema.parse({
    ...drafted,
    patches: [
      ...members.slice(0, at),
      {
        kind: 'declareJournalCostObject',
        entityId: entity,
        scope: 'line',
        relationId: ns + 'relation.custom_journal_outgoing_request',
        operationId: ns + 'operation.bookkeeping_draft_post',
      },
      { ...members[at], costObjectLink: 'record' },
      ...members.slice(at + 1),
    ],
  });
  const configured = applyCustomizationPatches(
    firstPartyAuthored,
    [preparePatchForRecording(change)],
    undefined,
    true,
  );
  assert.ok(
    configured.status === 'applied',
    JSON.stringify(configured.status === 'applied' ? null : configured),
  );
  const issue = (configured.authored.operations as Json[]).find(
    (o) =>
      (o.documentPosting as Json | undefined)?.effect === 'issue' &&
      String(o.operationId).includes(source),
  )?.documentPosting as Json | undefined;
  assert.ok(issue?.costObjectLink, 'the issue does not name its record');
  assert.equal(issue.costObjectLink, (issue.roles as Json).costObject);
  return rentalApplication(
    enrolled ? withReceiptBooks(configured.authored) : configured.authored,
    customPermissionBindings(configured.authored),
  );
}

type Journey = {
  pool: Pool;
  scope: string[];
  recordId: string;
  panel: () => Promise<Json>;
  returnStock: () => Promise<unknown>;
  world: ReturnType<typeof worldOver>;
  /** SQL in one transaction, as the signed-in manager or another person. */
  scoped: <T>(run: (db: PoolClient) => Promise<T>, as?: string) => Promise<T>;
  /** The record's own archive move is refused while its taken stock stays. */
  archiveRefused: () => Promise<void>;
  /** Publish another design (an unrelated record type) through Customize. */
  republish: () => Promise<void>;
};

async function journey(
  enrolled: boolean,
  run: (ctx: Journey) => Promise<void>,
  // COST-OBJECT-SOURCES-2: retire the cost of sales account just before the
  // take is confirmed, so its journal is held (missingMap).
  hold = false,
) {
  const compiledApplication = application(enrolled);
  await withEphemeralPostgres(
    'stock-issue-cost-object',
    async ({ pool, connection }) => {
      const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
      const tenantSlug = 'stock-issue-cost-object';
      const runtime = await createComposedApplicationRuntime({
        compiledApplication,
        databaseUrl,
        tenantSlug,
        migrationsDirectory,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        queryPolicyNarrowing: 'none',
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      });
      try {
        const world = worldOver(runtime, String(connection.database));
        const scope = await runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (v) => [v.tenantId, v.environmentId, COMPANY],
        );
        await pool.query(
          "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
          scope,
        );
        await pool.query(
          'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
          scope,
        );
        const invoke = async (...args: Parameters<typeof world.invoke>) => {
          const r = await world.invoke(...args);
          assert.equal(r.outcome, 'succeeded', args[0] + JSON.stringify(r));
          return r;
        };
        const location = randomUUID();
        await invoke('location_create', {
          recordId: location,
          relations: {},
          values: {
            [ns + 'field.location_code']: 'MAIN',
            [ns + 'field.location_name']: 'Main',
            [ns + 'field.location_type']: ns + 'option.warehouse',
          },
        });
        const customer = randomUUID();
        await invoke('party_create', {
          recordId: customer,
          values: {
            [ns + 'field.party_number']: 'C-01',
            [ns + 'field.party_name']: 'Account A',
            [ns + 'field.party_contact_summary']: 'Agreed terms',
          },
        });
        const product = randomUUID();
        await invoke('item_create', {
          recordId: product,
          relations: {},
          values: {
            [ns + 'field.item_sku']: 'UNIT-1',
            [ns + 'field.item_name']: 'Sample',
            [ns + 'field.item_base_unit']: 'EA',
          },
        });
        const { recordId } = await world.create(
          source,
          { name: 'Job 1', currency: 'CAD' },
          { customer, location },
        );
        const { recordId: requestLine } = await world.create(
          source + '_lines',
          {
            line_number: '1',
            description: 'Part',
            requested: '6',
            charge: '33.06',
          },
          { parent: recordId, product },
        );
        await invoke(source + '_action_open', {
          recordId,
          expectedRevision: 1,
        });
        const books = enrolled
          ? await enrolBuilderBooks(pool, scope, false)
          : undefined;
        const principal = await runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (v) => v.principalId,
        );
        const scoped = async <T>(
          fn: (db: PoolClient) => Promise<T>,
          as = principal,
        ) => {
          const db = await pool.connect();
          try {
            await db.query('BEGIN');
            await db.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [scope[0], scope[1], as],
            );
            const result = await fn(db);
            await db.query('COMMIT');
            return result;
          } catch (error) {
            await db.query('ROLLBACK');
            throw error;
          } finally {
            db.release();
          }
        };
        const costAccount = (active: boolean) =>
          scoped(async (db) => {
            await db.query(
              `SELECT north_star_internal.ledger_put_account($1,cost_account,'5000','northstar.ledger:role.cost_of_sales','5000',$2)
                 FROM platform.stock_cost_of_sales_accounts WHERE (tenant_id,environment_id,company_id)=($3,$4,$1)`,
              [COMPANY, active, scope[0], scope[1]],
            );
          });
        const { returnStock } = await fulfillRequest(
          world,
          pool,
          scope,
          source,
          recordId,
          requestLine,
          product,
          location,
          true,
          books,
          {
            product: 'Sample (UNIT-1)',
            location: 'Main (MAIN)',
            record: 'Job 1',
          },
          hold ? { beforeIssue: () => costAccount(false), held: true } : {},
        );
        if (hold) await costAccount(true);
        const panel = async () =>
          (await world.read(source, recordId)).costObjectProfitAndLoss as Json;
        const archiveRefused = async () => {
          await assert.rejects(
            world.invoke(source + '_archive', {
              recordId,
              expectedRevision: (await world.read(source, recordId)).revision,
            }),
            /record has active dependent records/u,
            'a record with taken stock was archived',
          );
          assert.equal((await world.read(source, recordId)).archived, false);
        };
        const republish = async () => {
          const before = await activeRelease(pool, scope);
          const opened = await openCustomizeService({
            compiledApplication,
            databaseUrl,
            tenantSlug,
          });
          try {
            await activateMapFixtureChange(opened.service, {
              kind: 'addRecordType',
              companyOwnership: 'entityOwned',
              label: 'Shelf note',
              fields: [{ type: 'text', label: 'Name', required: true }],
            });
          } finally {
            await opened.close();
          }
          assert.notEqual(
            await activeRelease(pool, scope),
            before,
            'no new release was published',
          );
        };
        await run({
          pool,
          scope,
          recordId,
          panel,
          returnStock,
          world,
          scoped,
          archiveRefused,
          republish,
        });
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

const activeRelease = async (pool: Pool, scope: string[]) =>
  (
    await pool.query<{ release: string }>(
      'SELECT release_id::text AS release FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
      scope.slice(0, 2),
    )
  ).rows[0]!.release;

/** Every stock journal line of the company, with the record it names. */
const stockLines = async (pool: Pool, scope: string[]) =>
  (
    await pool.query<{
      reason: string;
      role: string;
      side: string;
      amount: string;
      member: Json[] | null;
    }>(
      `SELECT x.reason_code AS reason,l.role_id AS role,l.side,l.amount::text AS amount,s.members AS member
         FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
         LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
           (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
        WHERE (x.tenant_id,x.environment_id,x.company_id)=($1,$2,$3) AND x.reason_code IN ('stock.shipment','stock.shipmentMirror','stock.release')
        ORDER BY x.entry_number,l.line_number`,
      scope,
    )
  ).rows;

test(
  'a take with stock accounting records its cost on its record, once, and a put back reverses it there',
  { timeout: 900_000 },
  async (t) => {
    await journey(
      true,
      async ({
        pool,
        scope,
        recordId,
        panel,
        returnStock,
        archiveRefused,
        republish,
        scoped,
      }) => {
        const member = [
          { dimensionId: 'costObject', entityId: entity, recordId },
        ];
        const asset = 'northstar.ledger:role.inventory_asset';
        const cost = 'northstar.ledger:role.cost_of_sales';
        await t.test(
          'the take stores its record on the cost line',
          async () => {
            assert.deepEqual(
              await stockLines(pool, scope),
              [
                {
                  reason: 'stock.shipment',
                  role: cost,
                  side: 'D',
                  amount: '1500',
                  member,
                },
                {
                  reason: 'stock.shipment',
                  role: asset,
                  side: 'C',
                  amount: '1500',
                  member: null,
                },
              ],
              'the cost line lost its record',
            );
          },
        );
        await t.test('the panel counts the part once, as parts', async () => {
          const pl = await panel();
          assert.equal(pl.status, 'available', JSON.stringify(pl));
          assert.deepEqual(
            [pl.totals, pl.partsNotIncluded, pl.sources],
            [
              [
                {
                  currency: 'CAD',
                  revenue: '0.00',
                  parts: '15.00',
                  otherCost: '0.00',
                  cost: '15.00',
                  margin: '-15.00',
                },
              ],
              0,
              ['stock'],
            ],
            'the panel counted a part twice or left it out',
          );
          const html = drawn(pl);
          assert.match(html, /the cost of parts taken from stock for it/u);
          assert.deepEqual(knownRows(html, POSTED), [
            ['CAD', '0.00', '15.00', '0.00', '15.00', '-15.00'],
          ]);
          assert.match(html, />Stock taken<\/td>/u);
        });
        await t.test(
          'FREIGHT-COST-1: a later cost of the goods taken counts on the record they were taken for',
          async () => {
            const { rows } = await pool.query<{
              asset: ReturnType<typeof randomUUID>;
              cost: ReturnType<typeof randomUUID>;
              movement: string;
              quantity: string;
              out: string;
            }>(
              `SELECT b.asset_account AS asset,s.cost_account AS cost,m.movement_id AS movement,m.quantity_delta::text AS quantity,
                  (SELECT -sum(o.quantity_delta) FROM platform.inventory_movement_facts o WHERE o.item_id=m.item_id AND o.effect='issue')::text AS out
                 FROM platform.stock_accounting_companies b JOIN platform.stock_cost_of_sales_accounts s USING (tenant_id,environment_id,company_id)
                 JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id) WHERE m.effect='receipt'`,
            );
            assert.equal(rows.length, 1);
            const costs = await stockCosts(
              { pool, scope: { t: scope[0]!, e: scope[1]! } as never },
              {
                scoped,
                accounts: {
                  asset: rows[0]!.asset,
                  cost: rows[0]!.cost,
                  clearing: randomUUID(),
                },
                account: (db, id, code, role, active = true) =>
                  db.query(
                    'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,$5)',
                    [
                      COMPANY,
                      id,
                      code,
                      'northstar.ledger:role.' + role,
                      active,
                    ],
                  ),
              },
            );
            const bill = await costs.bill(1000);
            // The part of 10.00 that went with the goods taken, in cents.
            const gone = Math.round(
              (1000 * Number(rows[0]!.out)) / Number(rows[0]!.quantity),
            );
            assert.ok(gone > 0 && gone < 1000, JSON.stringify(rows));
            const added = await costs.add(bill, {
              amount: '10',
              split: 'value',
              receipts: rows[0]!.movement,
            });
            const parts = async () =>
              ((await panel()).totals as Json[]).map((x) => x.parts);
            // Read, then undone: the tests after this one find no later cost.
            const reached = await parts();
            await costs.undo(bill, added.id);
            assert.deepEqual(
              [added.plan.gone, reached],
              [
                [{ entity, record: recordId, amount: String(gone) }],
                [((1500 + gone) / 100).toFixed(2)],
              ],
              'the later cost did not reach the record',
            );
            assert.deepEqual(await parts(), ['15.00']);
          },
        );
        await t.test(
          'a put back reverses the cost on the same record',
          async () => {
            // COST-OBJECT-SOURCES-2 (review M2): another design is published
            // between the take and the put back; the put back mirrors the
            // original entry, record included. The record itself cannot be
            // archived while its taken stock stays on it (the slips are its
            // dependents and nobody archives a slip by hand), so a put back
            // never meets an archived record.
            await archiveRefused();
            await republish();
            await returnStock();
            assert.deepEqual(
              (await stockLines(pool, scope)).slice(2),
              [
                {
                  reason: 'stock.shipmentMirror',
                  role: cost,
                  side: 'C',
                  amount: '1500',
                  member,
                },
                {
                  reason: 'stock.shipmentMirror',
                  role: asset,
                  side: 'D',
                  amount: '1500',
                  member: null,
                },
              ],
              'the return credited another record',
            );
            const pl = await panel();
            assert.deepEqual(
              [
                (pl.totals as Json[]).map((x) => [x.parts, x.cost]),
                (pl.postings as Json[]).map((p) => [
                  p.source,
                  p.side,
                  p.amount,
                ]),
                pl.partsNotIncluded,
              ],
              [
                [['0.00', '0.00']],
                [
                  ['stock', 'debit', '15.00'],
                  ['stock', 'debit', '6.00'],
                  ['stock', 'credit', '6.00'],
                  ['stock', 'credit', '15.00'],
                ],
                0,
              ],
              'the put back did not net the part on its record',
            );
          },
        );
      },
    );
  },
);

test(
  'without stock accounting a take posts nothing and the panel says its part cost is not included',
  { timeout: 900_000 },
  async () => {
    await journey(false, async ({ pool, scope, panel, returnStock }) => {
      assert.deepEqual(await stockLines(pool, scope), [], 'a take posted');
      const pl = await panel();
      assert.equal(pl.status, 'available', JSON.stringify(pl));
      assert.deepEqual(
        [pl.totals, pl.partsNotIncluded],
        [[], 1],
        'the panel did not count the part as not included',
      );
      assert.match(
        drawn(pl),
        /1 part line taken from stock for this record has no cost here/u,
      );
      // COST-OBJECT-SOURCES-2 (review L1): a put back is not a part taken,
      // and the take it reverses is no longer out on the record.
      await returnStock();
      const back = await panel();
      assert.deepEqual(
        [back.totals, back.partsNotIncluded, back.putBacksWaiting],
        [[], 0, 0],
        'a put back counted as a part taken',
      );
      assert.doesNotMatch(drawn(back), /costing:source\.posted"/u);
    });
  },
);

test(
  'a held take posts on its record only for a releaser who may read it, beside the record’s other cost',
  { timeout: 900_000 },
  async (t) => {
    await journey(
      true,
      async ({ pool, scope, recordId, panel, scoped, archiveRefused }) => {
        const member = [
          { dimensionId: 'costObject', entityId: entity, recordId },
        ];
        const held = async () =>
          (
            await pool.query<{ tx: string; at: string; reason: string }>(
              `SELECT o.transaction_id AS tx,o.hold_reason AS reason,
                 (SELECT max(m.effective_at) FROM platform.inventory_movement_facts m
                   WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(o.tenant_id,o.environment_id,o.company_id,o.transaction_id))::text AS at
                 FROM platform.stock_accounting_outcomes o
                WHERE (o.tenant_id,o.environment_id,o.company_id)=($1,$2,$3) AND o.disposition='held'
                  AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
                    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(o.tenant_id,o.environment_id,o.company_id,o.transaction_id))`,
              scope,
            )
          ).rows;
        const release = (tx: string, at: string, as?: string) =>
          scoped(
            (db) =>
              db.query(
                'SELECT north_star_internal.stock_release_hold($1,$2,$3::timestamptz) AS entry',
                [COMPANY, tx, at],
              ),
            as,
          );
        await t.test('the take waits without a journal', async () => {
          const [hold] = await held();
          assert.equal(hold?.reason, 'missingMap', JSON.stringify(hold));
          assert.deepEqual(await stockLines(pool, scope), []);
          const pl = await panel();
          assert.deepEqual(
            [pl.totals, pl.partsNotIncluded],
            [[], 1],
            'a held take was counted, or not said',
          );
        });
        await t.test(
          'released by a person who may not read its record, it is refused in plain words and nothing posts',
          async () => {
            // The review's archived job: a record with taken stock cannot be
            // archived, so the reachable case is a releaser without read on
            // the record (or a type no longer marked a cost object).
            await archiveRefused();
            const [hold] = await held();
            assert.ok(hold, 'the take was no longer held');
            const refusal = await release(hold.tx, hold.at, randomUUID()).then(
              () => undefined,
              (error: unknown) => error,
            );
            assert.match(
              String((refusal as Error | undefined)?.message),
              /^ledger\.costObjectUnavailable$/u,
              'the held take posted without its record',
            );
            const said = translateInventoryPostingError(refusal) as Error;
            assert.match(
              said.message,
              /archived.*Restore the record or ask for access to it, then try again/u,
            );
            assert.deepEqual(await stockLines(pool, scope), []);
            assert.equal((await held()).length, 1, 'the hold was lost');
          },
        );
        await t.test(
          'released by a person who may read it, the cost posts on the record',
          async () => {
            const [hold] = await held();
            assert.ok(hold, 'the take was no longer held');
            await release(hold.tx, hold.at);
            assert.deepEqual(
              await stockLines(pool, scope),
              [
                {
                  reason: 'stock.release',
                  role: 'northstar.ledger:role.cost_of_sales',
                  side: 'D',
                  amount: '1500',
                  member,
                },
                {
                  reason: 'stock.release',
                  role: 'northstar.ledger:role.inventory_asset',
                  side: 'C',
                  amount: '1500',
                  member: null,
                },
              ],
              'the released take lost its record',
            );
            assert.deepEqual(await held(), []);
          },
        );
        await t.test(
          'parts and other cost on one record add up to its cost',
          async () => {
            // A manual journal names the same record: an expense of 7.00.
            await scoped(async (db) => {
              const account: Record<string, string> = {};
              for (const [code, kind] of [
                ['1000', 'cash'],
                ['6000', 'expense'],
              ] as const) {
                account[code] = randomUUID();
                await db.query(
                  'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
                  [
                    COMPANY,
                    account[code],
                    code,
                    'northstar.ledger:role.' + kind,
                  ],
                );
              }
              await db.query(
                `SELECT north_star_internal.ledger_write_entry(p.release_id,$1,'manual',jsonb_build_object('civil',current_date::text),'CAD',$2,$3,NULL)
                   FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($4,$5)`,
                [
                  COMPANY,
                  JSON.stringify([
                    {
                      accountId: account['6000'],
                      side: 'D',
                      amount: 700,
                      costObject: member[0],
                    },
                    { accountId: account['1000'], side: 'C', amount: 700 },
                  ]),
                  { operationReceiptId: randomUUID(), entryOrdinal: 1 },
                  scope[0],
                  scope[1],
                ],
              );
            });
            const pl = await panel();
            assert.equal(pl.status, 'available', JSON.stringify(pl));
            assert.deepEqual(
              [pl.totals, pl.partsNotIncluded, pl.putBacksWaiting, pl.sources],
              [
                [
                  {
                    currency: 'CAD',
                    revenue: '0.00',
                    parts: '15.00',
                    otherCost: '7.00',
                    cost: '22.00',
                    margin: '-22.00',
                  },
                ],
                0,
                0,
                ['journal', 'stock'],
              ],
              'parts and other cost did not partition the record’s cost',
            );
            assert.deepEqual(knownRows(drawn(pl), POSTED), [
              ['CAD', '0.00', '15.00', '7.00', '22.00', '-22.00'],
            ]);
          },
        );
      },
      true,
    );
  },
);
