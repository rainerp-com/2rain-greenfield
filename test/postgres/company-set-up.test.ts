// postgres-suite: postgres-902 (estimate 200 s)
/**
 * COMPANY-2, part 1: a company is made, or brought back, with its stock ready,
 * in the write that makes it and on every way there is: the form, the
 * assistant, the copy, the restore, and among other records in one press. The
 * company type has a name of this business's own.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  commitRecordWrites,
  withRecordWriterChildRequest,
} from '../../packages/postgres-provider/src/record-writer-transaction.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { ids, onHand } from '../agent/arrange.js';
import { house, N, withBoatHouses } from '../helpers/company-set-up-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';

const LIST = {
  cursor: null,
  matchMode: 'substring',
  pageSize: 100,
  relationLabels: [],
  schemaVersion: 'northstar.shared-list-query/v1',
  search: '',
  sort: [],
};

test(
  'a company takes goods in from the moment it is made, on every way',
  { timeout: 900_000 },
  async (t) => {
    await withBoatHouses('company-set-up', async (w) => {
      const { pool } = w;
      const companies = async () =>
        (await w.settings()).map(({ company }) => company);
      const code = async (called: string) =>
        (
          await pool.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${await w.table()} r WHERE to_jsonb(r)::text LIKE '%"'||$1||'"%'`,
            [called],
          )
        ).rows[0]!.id;

      await t.test(
        'the check of a version leaves no row of the stock engine',
        async () => {
          // It tries the version in a place of its own (0523), with companies
          // of its own; here stands the one there was, and nothing archived.
          const { rows } = await pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM ${await w.table()} WHERE (tenant_id,environment_id) IN
               (SELECT tenant_id,id FROM platform.environments WHERE (tenant_id,trial_of)=($1,$2))`,
            [...w.scope],
          );
          assert.ok(rows[0]!.n > 0, 'the check made no company');
          const { all, live } = await w.companies();
          assert.equal(all, 1, 'a company of the check stands here');
          assert.deepEqual(live, [COMPANY]);
          assert.deepEqual(await companies(), [COMPANY]);
        },
      );

      await t.test('the form, filled in by a person', async () => {
        const { page, close } = await clicksOn(w.app.baseUrl);
        try {
          page.setDefaultTimeout(20_000);
          await page.goto(
            `${w.app.baseUrl}/?surface=${N}surface.legal_entity_form`,
          );
          const fill = (name: string) =>
            page.locator(`[name="value:${house(name)}"]`);
          await fill('code').fill('FORM');
          await fill('name').fill('House FORM');
          await fill('is_default').selectOption('false');
          await fill('status').selectOption(
            `${N}option.legal_entity_status_active`,
          );
          assert.match(
            await page.locator('main').innerText(),
            /New Boat house/u,
          );
          await page.getByRole('button', { name: 'Save', exact: true }).click();
          await page.getByText('Create complete').waitFor();
        } finally {
          await close();
        }
        assert.equal(await w.takeIn(await code('FORM')), 10);
      });

      await t.test('the assistant, after a yes', async () => {
        const asked = w.input('ASSISTED');
        const made = await w
          .in()
          .invoke('legal_entity_create', asked, { channel: 'AGENT' });
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        assert.equal(await w.takeIn(asked.recordId), 10);
      });

      const second = await w.make('SECOND');
      await t.test('the button that copies one', async () => {
        const at = {
          surfaceId: `${N}surface.legal_entity_detail`,
          actionId: await w.button('copyRecord'),
          company: COMPANY,
          recordId: second,
          rowId: null,
        };
        const answers = { name: 'COPIED' };
        const key = randomUUID();
        const seen = await w.as('manager', (view) =>
          w.app.runtime.stepButtons.read(
            view,
            at,
            { answers, search: {} },
            false,
            undefined,
            key,
          ),
        );
        assert.equal(seen?.kind, 'review', JSON.stringify(seen));
        const before = (await companies()).length;
        await w.as('manager', (view) =>
          w.app.runtime.stepButtons.confirm(view, at, answers, {
            digest: (seen as unknown as { digest: string }).digest,
            proof: (seen as { proof?: string | null }).proof ?? null,
            requestKey: key,
            carry: null,
          }),
        );
        assert.equal((await companies()).length, before + 1);
        assert.equal(await w.takeIn(await code('COPIED')), 10);
      });

      await t.test(
        'in one press with other records, each under its own savepoint',
        async () => {
          const [one, two] = [w.input('PRESS-1'), w.input('PRESS-2')];
          const { runtime } = w.app;
          await w.as('manager', (view) =>
            commitRecordWrites(
              runtime.bulkJobs!['pool'],
              trustedContextForRequestRuntimeView(view),
              randomUUID(),
              async () => {
                for (const input of [one, two])
                  await withRecordWriterChildRequest(view, (child) =>
                    runtime.operationGateway.invoke(
                      child as never,
                      {
                        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: `${N}operation.legal_entity_create`,
                        input,
                        idempotencyKey: randomUUID(),
                        confirmationGrant: null,
                      },
                      runtime.operationMediation.issueInvocation(
                        child as never,
                        'UI',
                      ),
                    ),
                  );
              },
            ),
          );
          for (const { recordId } of [one, two])
            assert.equal(await w.takeIn(recordId), 10);
        },
      );

      await t.test('one that comes back from the archive', async () => {
        const back = await w.make('BACK');
        await w.move(back, 'archive');
        // As one that was made before companies were set up.
        await pool.query(
          'DELETE FROM platform.inventory_posting_configurations WHERE legal_entity_id=$1',
          [back],
        );
        await w.move(back, 'restore');
        assert.equal(await w.takeIn(back), 10);
        const kept = await w.settings();
        await w.takeIn(back, '1');
        assert.deepEqual(await w.settings(), kept);
      });

      await t.test(
        'the settings are the first company’s, but never stock below zero',
        async () => {
          const own = async (company: string) =>
            (await w.settings()).find((one) => one.company === company)!.row;
          const first = await own(COMPANY);
          assert.deepEqual(await own(second), first);
          await pool.query(
            `UPDATE platform.inventory_posting_configurations SET maximum_backdate_days=21, negative_stock='allow',
               count_reason_requirement='codeAndNarrative', transfer_approval_threshold=40 WHERE legal_entity_id=$1`,
            [COMPANY],
          );
          const third = await w.make('THIRD');
          assert.deepEqual(await own(third), {
            ...(await own(COMPANY)),
            negative_stock: 'reject',
          });
          assert.equal((await own(third)).maximum_backdate_days, 21);
          assert.deepEqual(await own(second), first, 'an older one changed');
          await pool.query(
            `UPDATE platform.inventory_posting_configurations SET maximum_backdate_days=7, negative_stock='reject',
               count_reason_requirement=$2, transfer_approval_threshold=NULL WHERE legal_entity_id=$1`,
            [COMPANY, first.count_reason_requirement],
          );
          assert.deepEqual(await own(COMPANY), first);
        },
      );

      await t.test(
        'a record type made here takes its parts from the new company’s stock',
        async () => {
          const made = await w.make('REPAIRS');
          await w.takeIn(made);
          const { notebook, calgary } = ids();
          const before = await onHand(w.in(), notebook, calgary);
          const [order, line] = [randomUUID(), randomUUID()];
          const type = `custom_repair_order`;
          const put = async (operation: string, input: object) => {
            const done = await w.in(made).invoke(operation, input as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          await put(`${type}_create`, {
            recordId: order,
            legalEntityId: made,
            values: { [`${N}field.${type}_name`]: 'Mast' },
            relations: { [`${N}relation.${type}_take_from`]: calgary },
          });
          await put(`${type}_lines_create`, {
            recordId: line,
            legalEntityId: made,
            values: {
              [`${N}field.${type}_lines_line_number`]: '1',
              [`${N}field.${type}_lines_qty`]: '3',
            },
            relations: {
              [`${N}relation.${type}_lines_parent`]: order,
              [`${N}relation.${type}_lines_item`]: notebook,
            },
          });
          await put(`${type}_lines_stock_draft_take`, { recordId: order });
          const slips = await w.as('manager', (view) =>
            w.app.runtime.queryGateway.invoke(view, {
              schemaVersion: 'northstar.semantic-query-request/v1',
              queryId: `${N}query.${type}_lines_stock_slip_list`,
              arguments: {
                includeArchived: false,
                [`${N}parameter.${type}_lines_stock_slip_list_legal_entity_scope`]:
                  made,
                list: LIST,
              },
            } as never),
          );
          assert.equal(slips.records.length, 1);
          const operationId = `${N}operation.${type}_lines_stock_slip_take`;
          await w.as('manager', async (view) => {
            const { operationGateway, operationMediation } = w.app.runtime;
            const reviewed = await operationGateway.prepareIssueConfirmation(
              view,
              operationId,
              slips.records[0]!.recordId,
              made,
            );
            const done = await operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: reviewed.review.input,
                confirmationGrant: reviewed.grant,
                idempotencyKey: randomUUID(),
              },
              operationMediation.issueInvocation(view, 'UI'),
            );
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          });
          assert.equal(await onHand(w.in(made), notebook, calgary), 7);
          assert.equal(await onHand(w.in(), notebook, calgary), before);
        },
      );

      await t.test(
        'only the write that makes a company may call it, for that company alone',
        async () => {
          const call = (company: string) =>
            w.past('north_star_module_runtime', (client) =>
              client
                .query('SELECT north_star_internal.company_set_up($1) AS did', [
                  company,
                ])
                .then(
                  ({ rows }) => JSON.stringify(rows),
                  (error: Error) => error.message,
                ),
            );
          assert.equal(
            await call(second),
            'companySetup.notThisWrite',
            'a company of yesterday was set up',
          );
          // Written in this very transaction, past the program.
          const asked = async (change: string, scope: readonly string[]) => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(change);
              await client.query(
                `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)`,
                [...scope, randomUUID()],
              );
              await client.query('SET LOCAL ROLE north_star_module_runtime');
              return await client
                .query('SELECT north_star_internal.company_set_up($1) AS did', [
                  second,
                ])
                .then(
                  ({ rows }) => rows as unknown,
                  (error: Error) => error.message,
                );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          };
          const touch = `SET LOCAL session_replication_role=replica; UPDATE ${await w.table()} SET revision=revision WHERE record_id='${second}'`;
          assert.equal(
            await asked(
              `${touch}; ${touch.replace('revision=revision', 'archived_at=now()')}`,
              w.scope,
            ),
            'companySetup.notThisWrite',
            'an archived company was set up',
          );
          // Another tenant that runs the same version, and names this company.
          const [tenant, environment] = [randomUUID(), randomUUID()];
          const beside = [
            ['active_release_pointers', { pointer_id: randomUUID() }],
            ['tenant_release_projection_links', {}],
            ['tenant_release_chunk_links', {}],
          ]
            .map(
              ([table, more]) =>
                `INSERT INTO platform.${table as string} SELECT (jsonb_populate_record(x,'${JSON.stringify({ tenant_id: tenant, environment_id: environment, ...(more as object) })}')).* FROM platform.${table as string} x WHERE x.tenant_id='${w.scope[0]}'`,
            )
            .join(';');
          assert.equal(
            await asked(`${touch};${beside}`, [tenant, environment]),
            'companySetup.notThisWrite',
            'a company of another tenant was set up',
          );
          // In its own scope the same call goes through, and adds nothing twice.
          assert.deepEqual(await asked(touch, w.scope), [{ did: [] }]);
          assert.equal(await asked(touch, ['', '']), 'companySetup.scope');

          const { rows } = await pool.query<{ role: string; login: boolean }>(
            `SELECT r.rolname AS role, r.rolcanlogin AS login FROM pg_proc p CROSS JOIN pg_roles r
              WHERE p.proname IN ('company_set_up','company_stock_begin','companies_set_up_missing')
                AND NOT r.rolsuper AND has_function_privilege(r.oid,p.oid,'EXECUTE') ORDER BY 1`,
          );
          // The record writer's role, a login of our own server that no person
          // has, and the two roles that are members of it.
          assert.deepEqual(rows, [
            { role: 'north_star_fulfillment_projection_writer', login: false },
            { role: 'north_star_module_runtime', login: true },
            { role: 'north_star_receipt_projection_writer', login: false },
          ]);
        },
      );

      await t.test(
        'a person of the new company alone reads nothing of the first',
        async () => {
          const buyer = await w.as('buyer', (view) =>
            Promise.resolve(view.principalId),
          );
          const [tenantId, environmentId] = w.scope;
          const roles = await rolesOf(pool, { tenantId, environmentId }, buyer);
          const read = (query: string, company: string) =>
            w.as('buyer', (view) =>
              w.app.runtime.queryGateway
                .invoke(view, {
                  schemaVersion: 'northstar.semantic-query-request/v1',
                  queryId: `${N}query.${query}_list`,
                  arguments: {
                    includeArchived: false,
                    [`${N}parameter.${query}_list_legal_entity_scope`]: company,
                    list: LIST,
                  },
                } as never)
                .then(
                  ({ records }) => records.length,
                  (error: Error) => error.name,
                ),
            );
          const lists = [
            'posted_stock_balance',
            'inventory_movement',
            'inventory_transaction',
            'reservation',
            'inventory_period_lock',
          ];
          await w.takeIn(COMPANY);
          for (const query of lists.slice(0, 3))
            assert.ok(Number(await read(query, COMPANY)) > 0, query);
          await roles({ company: second });
          try {
            await w.takeIn(second);
            for (const query of lists)
              assert.equal(
                await read(query, COMPANY),
                'SemanticQueryPolicyDeniedError',
                query,
              );
            assert.ok(Number(await read('posted_stock_balance', second)) > 0);
          } finally {
            await roles({ company: null });
          }
        },
      );
    });
  },
);
