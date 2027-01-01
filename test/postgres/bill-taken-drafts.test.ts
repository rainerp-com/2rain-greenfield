// postgres-suite: postgres-365 (estimate 323 s)
/**
 * BILL-TAKEN-1 beside HOURS-TO-BILL-1, on PostgreSQL, on one record whose
 * lines take stock and whose people clock time:
 *
 * - one job, one invoice: its goods and its time land on one draft, whichever
 *   button is pressed first;
 * - the owner moves the button that bills what was taken to another invoice
 *   type. Goods on a live draft of the first type are named with the way out;
 *   on a removed draft, or as a removed line, they are billable again, once;
 *   on an issued invoice they count until it is voided.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Pool } from 'pg';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  getOf,
  lineStockPositionRead,
} from '../../packages/postgres-provider/src/line-stock-position-read.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  BILL,
  JOB,
  SERVICE_INVOICE,
  takenDraftsApplication,
} from '../helpers/taken-drafts-fixture.js';
import { TIME, timeBillingWorld } from '../helpers/time-billing-world.js';
import { headers } from '../helpers/time-clock-world.js';

const STOCK = deriveLineStockIds(`${NS}:entity.${JOB}_lines`);
const SLIP = STOCK.slipEntityId.split(':entity.')[1]!;
const local = (operationId: string) => operationId.split(':operation.')[1]!;

test('what was taken shares one draft with time, and is never lost on a removed draft', async (t) => {
  const began = performance.now();
  const mark = (phase: string) =>
    t.diagnostic(
      `${phase}: ${String(Math.round((performance.now() - began) / 1000))} s`,
    );
  const { release: compile, taken } = takenDraftsApplication();
  const release = compile();
  await withEphemeralPostgres(
    'bill-taken-drafts',
    async ({ connection, pool }) => {
      const database = String(connection.database);
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
      const tenantSlug = 'bill-taken-drafts';
      const runtime = await openComposedApplicationRuntime({
        compiledApplication: release,
        databaseUrl,
        tenantSlug,
      });
      const s = await timeBillingWorld(
        tenantSlug,
        release,
        Object.assign(worldOver(runtime, database, databaseUrl, tenantSlug), {
          close: () => runtime.close(),
        }),
        false,
      );
      const { w } = s;
      const { service, close } = await openCustomizeService({
        compiledApplication: release,
        databaseUrl,
        tenantSlug,
      });
      // The page reads what bills claim as the application's own login.
      const reader = new Pool({
        ...connection,
        user: 'north_star_runtime',
        max: 1,
      });
      try {
        const publish = async (document: string) => {
          const drafted = await service.draft(
            taken(document) as never,
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await service.approve(drafted.patchId);
          const live = await service.activate(drafted.patchId);
          assert.equal(live.status, 'activated', JSON.stringify(live));
        };
        const onto = (document: string) =>
          `${JOB}_${document.replace('custom_', '')}_generate`;
        const press = (job: string, operation: string) =>
          s.press(JOB, job, w.ana, operation);
        const refused = (job: string, document: string) =>
          s.refusedPress(JOB, job, w.ana, onto(document));
        const confirm = async (operationId: string, recordId: string) => {
          const { runtime: live } = w.world;
          const reviewed = await live.entry.run(headers('manager'), (view) =>
            live.operationGateway.prepareIssueConfirmation(
              view,
              operationId,
              recordId,
              COMPANY,
            ),
          );
          const result = await live.entry.run(headers('manager'), (view) =>
            live.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: reviewed.review.input,
                confirmationGrant: reviewed.grant,
                idempotencyKey: crypto.randomUUID(),
              },
              live.operationMediation.issueInvocation(view, 'UI'),
            ),
          );
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        };
        const location = await s.made('location', {
          code: 'STORE',
          name: 'Store',
          type: `${NS}:option.warehouse`,
        });
        const product = await s.made('item', {
          sku: 'KIT-1',
          name: 'Kit',
          base_unit: 'EA',
        });
        {
          const opening = crypto.randomUUID();
          const at = new Date().toISOString();
          await w.world.create(
            'inventory_transaction',
            {
              actor_id: 'fixture',
              effective_at: at,
              recorded_at: at,
              reason_code: 'SETUP',
              reason_narrative: 'Opening balance',
              source_id: opening,
              source_type: 'inventoryTransaction',
              state: `${NS}:option.inventory_transaction_state_draft`,
              type: `${NS}:option.inventory_transaction_type_adjustment`,
            },
            {},
            opening,
          );
          await w.world.create(
            'inventory_transaction_line',
            {
              item_id: product,
              to_location_id: location,
              line_number: '1',
              quantity: '1000',
              unit_id: 'EA',
            },
            { transaction: opening },
          );
          const post = 'inventory_transaction_post';
          if (
            await w.run('manager', async (view) =>
              requiresIssueReview(view, `${NS}:operation.${post}`),
            )
          )
            await confirm(`${NS}:operation.${post}`, opening);
          else await s.invoke(post, { recordId: opening, expectedRevision: 1 });
        }
        let minute = 0;
        /** An open job for 10 at 5.00 that took them all. */
        const job = async (name: string) => {
          const recordId = await s.made(
            JOB,
            { name, currency: 'CAD', rate: '90' },
            { customer: s.customer, location },
          );
          await s.made(
            `${JOB}_lines`,
            {
              line_number: '1',
              description: 'Seal kit',
              quantity: '10',
              quote: '5',
              charge: '50',
            },
            { parent: recordId, product },
          );
          await s.move(JOB, recordId, 'open');
          await takeRest(recordId, `${name}/1`);
          return recordId;
        };
        const slipOf = async (slipName: string) => {
          const [slip] = await w.world.list(`${NS}:query.${SLIP}_list`, {
            fieldFilters: [
              { fieldId: `${NS}:field.${SLIP}_name`, value: slipName },
            ],
          });
          return slip!.recordId;
        };
        const takeRest = async (recordId: string, slipName: string) => {
          await s.invoke(local(STOCK.takeOperationId), { recordId });
          await confirm(STOCK.issueOperationId, await slipOf(slipName));
        };
        const removeLine = async (document: string, invoice: string) => {
          const [line] = await w.world.list(
            `${NS}:query.${document}_lines_list`,
            {
              parentScope: {
                recordId: invoice,
                relationId: `${NS}:relation.${document}_lines_parent`,
              },
            },
          );
          await s.invoke(`${document}_lines_archive`, {
            recordId: line!.recordId,
            expectedRevision: line!.revision,
          });
        };

        mark('installed');
        await publish(BILL);
        mark('the button bills onto the first type');

        // One job, one invoice, whichever button is first.
        const GOODS = onto(BILL);
        for (const [name, order] of [
          ['Goods first', [GOODS, TIME(JOB)]],
          ['Time first', [TIME(JOB), GOODS]],
        ] as const) {
          const recordId = await job(name);
          await s.clocked(
            w.ben,
            JOB,
            recordId,
            new Date(Date.UTC(2025, 1, 3, 8, minute)).toISOString(),
            60,
          );
          minute += 61;
          const drafts = [];
          for (const operation of order)
            drafts.push((await press(recordId, operation)).documentId);
          assert.equal(
            new Set(drafts).size,
            1,
            `${name}: one job got more than one invoice`,
          );
          assert.deepEqual(
            (await s.lines(drafts[0]!)).map(([, amount]) => amount).sort(),
            ['50.00', '90.00'],
            name,
          );
        }
        mark('one draft for goods and time');
        // The world's own clock table is no part of any release, and a publish
        // that prepares storage refuses what it does not know.
        await w.admin.query(
          `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE plpgsql VOLATILE
             SET search_path = pg_catalog, pg_temp AS $$ BEGIN RETURN clock_timestamp(); END $$;
           DROP TABLE public.time_test_clock`,
        );

        const jobs: Record<string, { id: string; draft: string }> = {};
        for (const name of [
          'Live',
          'Line gone',
          'Draft gone',
          'Issued',
          'Back',
        ]) {
          const id = await job(name);
          jobs[name] = { id, draft: (await press(id, GOODS)).documentId! };
        }
        const [live, line, draft, issued, back] = Object.values(jobs);
        const sent = await s.issue(issued!.draft, '50');
        assert.equal(sent.outcome, 'succeeded', JSON.stringify(sent));
        // Billed for 10, edited to 15, and the other 5 drafted on this type.
        const edited = await job('Edited');
        const first = (await press(edited, GOODS)).documentId!;
        assert.equal((await s.issue(first, '50')).outcome, 'succeeded');
        const column = (field: string) =>
          physicalNameFor('column', `${NS}:field.${JOB}_lines_${field}`);
        const parent = physicalNameFor(
          'column',
          `${NS}:relation.${JOB}_lines_parent/target-record-id`,
        );
        // The job closes its lines once it is open; an owner's own lifecycle
        // may not. The stored edit is made here directly.
        const changed = await w.admin.query(
          `UPDATE north_star_module.${physicalNameFor('table', `${NS}:entity.${JOB}_lines`)}
              SET revision=revision+1, ${column('quantity')}=15, ${column('charge')}=75 WHERE ${parent}=$1`,
          [edited],
        );
        assert.equal(changed.rowCount, 1);
        await takeRest(edited, 'Edited/2');
        await press(edited, GOODS);
        assert.equal((await service.rollback()).status, 'rolledBack');
        await publish(SERVICE_INVOICE);
        mark('the button bills onto the second type');

        assert.equal(
          await refused(live!.id, SERVICE_INVOICE),
          'Seal kit on Live: 10 EA taken on Live/1 is already on the draft customer bill of CAD 50.00 (it has no number yet) and is not billed here. Issue that draft, or remove the line there and press again. Nothing new to bill on Live.',
          'the draft that holds the goods is not named',
        );
        assert.match(
          await refused(edited, SERVICE_INVOICE),
          /25\.00 is on the draft customer bill of CAD 25\.00 \(it has no number yet\); nothing more of it is to bill\. Nothing new to bill on Edited\.$/u,
          'goods on a draft of another type are said to be still to bill',
        );

        // The table of the page counts what a press would not bill again.
        const billed = async (recordId: string, hideEarlier = false) => {
          const { runtime: now } = w.world;
          const positions = lineStockPositionRead(
            {
              invoke: now.queryGateway.invoke.bind(now.queryGateway),
              previewEligibility: (view, queryId, ...rest) =>
                hideEarlier && queryId === getOf(NS + ':entity.' + BILL)
                  ? Promise.resolve('ineligible')
                  : now.queryGateway.previewEligibility(view, queryId, ...rest),
            },
            reader,
          );
          const [position] = await now.entry.run(headers('manager'), (view) =>
            positions(view, COMPANY, {
              entityId: `${NS}:entity.${JOB}`,
              recordId,
            }),
          );
          return position?.status === 'ready'
            ? position.lines.map((l) => l.billed)
            : position?.status;
        };
        assert.deepEqual(await billed(line!.id), ['10']);
        assert.deepEqual(
          await billed(issued!.id),
          ['10'],
          'moving the button lost what was billed on the first type',
        );
        assert.deepEqual(
          await billed(issued!.id, true),
          [undefined],
          'a hidden earlier bill disclosed a quantity',
        );
        assert.deepEqual(
          await billed(line!.id, true),
          [undefined],
          'a hidden earlier draft disclosed a quantity',
        );
        for (const { draft: removed } of [line!, draft!, back!])
          await removeLine(BILL, removed);
        await s.invoke(`${BILL}_archive`, {
          recordId: draft!.draft,
          expectedRevision: await s.revisionOf(BILL, draft!.draft),
        });
        assert.deepEqual(
          await billed(line!.id),
          ['0'],
          'the page counts goods of a removed line as billed',
        );
        for (const [name, { id }] of [
          ['Line gone', line!],
          ['Draft gone', draft!],
        ] as const) {
          const again = await press(id, onto(SERVICE_INVOICE)).catch(
            (error: unknown) =>
              assert.fail(`goods were lost: ${String(error)}`),
          );
          assert.deepEqual(again.notes, [
            `Something taken for ${name} was on another draft bill that was removed, so it is free to bill again.`,
          ]);
          assert.deepEqual(await s.lines(again.documentId!, SERVICE_INVOICE), [
            [`10 EA · ${name}/1`, '50.00'],
          ]);
          assert.equal(
            await refused(id, SERVICE_INVOICE),
            `Nothing new to bill on ${name}.`,
            'goods of a removed draft were billed twice',
          );
        }

        const returned = await s.invoke(local(STOCK.putBackOperationId), {
          recordId: await slipOf('Back/1'),
        });
        await confirm(STOCK.returnOperationId, returned.readBack!.recordId);
        assert.deepEqual(
          (await press(back!.id, onto(SERVICE_INVOICE))).notes,
          [
            'Something taken for Back was on another draft bill that was removed.',
          ],
          'goods that came back were called free to bill',
        );
        assert.equal(
          await refused(issued!.id, SERVICE_INVOICE),
          'Nothing new to bill on Issued.',
        );
        await s.invoke(`${BILL}_action_void`, {
          recordId: issued!.draft,
          expectedRevision: await s.revisionOf(BILL, issued!.draft),
          arguments: {},
        });
        const freed = await press(issued!.id, onto(SERVICE_INVOICE));
        assert.deepEqual(await s.lines(freed.documentId!, SERVICE_INVOICE), [
          ['10 EA · Issued/1', '50.00'],
        ]);
        const size = await pool.query<{ mb: string }>(
          'SELECT round((pg_database_size(current_database())+(SELECT sum(size) FROM pg_ls_waldir()))/1048576.0)::text AS mb',
        );
        t.diagnostic(`database and log: ${size.rows[0]!.mb} MB`);
        mark('done');
      } catch (error) {
        // Closing the runtime may hide it.
        t.diagnostic(String(error));
        throw error;
      } finally {
        await reader.end();
        await close();
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
