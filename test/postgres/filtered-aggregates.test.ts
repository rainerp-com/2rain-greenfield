// postgres-suite: postgres-39 (estimate 200 s)
/**
 * G13-FILTERED-AGGREGATES on PostgreSQL: work orders with visits that link to
 * them, in two companies. A count of open visits (filtered), the hours of the
 * visits in the 7 days before the order's start (windowed: start - 7 days
 * included, start itself not), and the longest visit (max), read on the get;
 * a validation that the hour limit covers the recent hours, computed in the
 * write with the window as the write leaves it, read under a grant in the
 * order's own company; and a visit write that waits on its order's lock.
 * The declaring release is installed, so release verification proves the
 * rule. Each assertion names the check whose removal reds it
 * (test/evidence/G13-FILTERED-AGGREGATES.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import { registeredSemanticQueryFromPinnedView } from '../../packages/runtime/src/semantic-query-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINK,
  LONGEST_VISIT,
  NS,
  o,
  OPEN_VISITS,
  RECENT_HOURS,
  v,
  VISIT_LIST,
  compileWorkOrders,
  workOrderApplication,
  workOrderAuthored,
} from '../helpers/filtered-aggregates-fixture.js';
import {
  canonical,
  lockWaiters,
  outcome,
  arrange,
  tableHolding,
  withRental,
} from '../helpers/line-totals-suite.js';
import {
  ALLOWED_LINES,
  h,
  l,
  LINE_COUNT,
  TEMPLATE_FORM,
} from '../helpers/line-totals-fixture.js';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { draftTemplateBinding } from '../../packages/customization/src/record-template-binding.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

test(
  'G13 aggregates: filtered, windowed and max over a reverse link, own company and live children only; a rule reads the total as the write leaves its window, under a grant in the order company; a visit write waits on its order',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'filtered-aggregates',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Installing runs release verification on the declaring release.
        const runtime = await startRuntime(databaseUrl, 'filtered-aggregates', {
          compiledApplication: workOrderApplication(
            workOrderAuthored({ rule: true }),
          ),
        }).catch((error: unknown) =>
          assert.fail(
            `the declaring release failed to install: ${String(
              (error as { code?: string }).code,
            )} ${(error as Error).message}`,
          ),
        );
        try {
          const world = worldOver(runtime, String(connection.database));
          const south = randomUUID();
          const southCreated = await world.invoke('legal_entity_create', {
            recordId: south,
            values: {
              [`${NS}:field.legal_entity_code`]: 'SOUTH',
              [`${NS}:field.legal_entity_name`]: 'South',
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
              [`${NS}:field.legal_entity_is_default`]: false,
            },
          });
          assert.equal(southCreated.outcome, 'succeeded');
          const order = async (company: string, name: string) => {
            const created = await world.invoke('custom_work_order_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              values: {
                [o('name')]: name,
                [o('start')]: '2026-03-10',
                [o('hour_limit')]: '100',
              },
            });
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            return created.readBack!;
          };
          const visit = (
            company: string,
            parent: string,
            status: string,
            hours: string,
            date: string,
          ) =>
            world.invoke('custom_visit_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              values: {
                [v('status')]: status,
                [v('hours')]: hours,
                [v('visit_date')]: date,
              },
              relations: { [LINK]: parent },
            });
          const created = async (
            ...args: Parameters<typeof visit>
          ): Promise<{ recordId: string; revision: number }> => {
            const result = await visit(...args);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const get = (recordId: string, company: string) =>
            world.runtime.entry.run(manager, (view) =>
              world.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${NS}:query.custom_work_order_get`,
                arguments: {
                  recordId,
                  [`${NS}:parameter.custom_work_order_get_legal_entity_scope`]:
                    company,
                },
              }),
            );
          const totals = async (
            recordId: string,
            company: string = COMPANY,
          ) => {
            const result = await get(recordId, company);
            assert.equal(result.records.length, 1, JSON.stringify(result));
            const values = result.records[0]!.values;
            return [OPEN_VISITS, RECENT_HOURS, LONGEST_VISIT].map((id) =>
              canonical(values[id]),
            );
          };

          const north = await order(COMPANY, 'North job');
          const neighbour = await order(COMPANY, 'North other job');
          const southern = await order(south, 'South job');
          // An empty order: a count and a sum are zero, a max is absent.
          assert.deepEqual(await totals(north.recordId), ['0', '0', null]);

          // From-edge (start - 7 days, included), inside and done, to-edge
          // (start itself, not included), before the window, and archived.
          await created(COMPANY, north.recordId, 'Open', '2', '2026-03-03');
          await created(COMPANY, north.recordId, 'Done', '3', '2026-03-09');
          const edge = await created(
            COMPANY,
            north.recordId,
            'Open',
            '5',
            '2026-03-10',
          );
          await created(COMPANY, north.recordId, 'Open', '7', '2026-03-02');
          const archived = await created(
            COMPANY,
            north.recordId,
            'Open',
            '11',
            '2026-03-05',
          );
          const archive = await world.invoke('custom_visit_archive', {
            recordId: archived.recordId,
            expectedRevision: archived.revision,
          });
          assert.equal(archive.outcome, 'succeeded', JSON.stringify(archive));
          // Another order's visit in the same company, and South's own.
          await created(
            COMPANY,
            neighbour.recordId,
            'Open',
            '13',
            '2026-03-05',
          );
          await created(south, southern.recordId, 'Open', '17', '2026-03-05');
          // A South visit cannot point at North's order at all.
          assert.doesNotMatch(
            await outcome(
              visit(south, north.recordId, 'Open', '19', '2026-03-05'),
            ),
            /"outcome":"succeeded"/u,
            "a South visit linked to North's order",
          );

          const [open, recent, longest] = await totals(north.recordId);
          // Asserted max first: only a counted archived, foreign-order or
          // foreign-company visit moves it (11, 13 or 17 hours).
          assert.equal(
            longest,
            '7',
            "an archived visit, another order's or another company's visit was counted",
          );
          assert.equal(
            recent,
            '5',
            'the window ends were not inclusive and exclusive as declared',
          );
          assert.equal(open, '3', 'the filter was not applied to the count');
          // South's own visit is inside South's window too.
          assert.deepEqual(await totals(southern.recordId, south), [
            '1',
            '17',
            '17',
          ]);

          // The rule: the hour limit covers the recent hours (5).
          const update = (
            record: { recordId: string; revision: number },
            patch: Record<string, string>,
          ) =>
            world.invoke('custom_work_order_update', {
              recordId: record.recordId,
              expectedRevision: record.revision,
              patch,
            });
          let current = north;
          const refused = await outcome(
            update(current, { [o('hour_limit')]: '4' }),
          );
          assert.match(
            refused,
            /MODULE_VALIDATION_REFUSED/u,
            'a limit below the recent hours was accepted',
          );
          const covered = await update(current, { [o('hour_limit')]: '5' });
          assert.equal(covered.outcome, 'succeeded', JSON.stringify(covered));
          current = covered.readBack!;
          // Moving the start moves the window the rule reads: from 03-04 the
          // window is 02-25..03-03, holding the 7 h and 2 h visits (9 h).
          assert.match(
            await outcome(
              update(current, {
                [o('start')]: '2026-03-04',
                [o('hour_limit')]: '8',
              }),
            ),
            /MODULE_VALIDATION_REFUSED/u,
            'the rule read the window as stored, not as the write leaves it',
          );
          // B1 (after the check above, so each mutation reds on its own
          // assertion): moving only the window's end (the start, to 03-04: 9 h in
          // the window) runs the rule, though the limit is unchanged.
          assert.match(
            await outcome(update(current, { [o('start')]: '2026-03-04' })),
            /MODULE_VALIDATION_REFUSED/u,
            "moving the window's end alone did not run the rule",
          );
          const moved = await update(current, {
            [o('start')]: '2026-03-04',
            [o('hour_limit')]: '9',
          });
          assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
          current = moved.readBack!;

          // A visit write waits on its order's lock (a rule reading the
          // total and a visit change are serialized). The holder's NO KEY
          // UPDATE does not block the foreign key's KEY SHARE, only the
          // aggregate's parent lock.
          const table = await tableHolding(pool, north.recordId);
          const holder = await pool.connect();
          let settled: string;
          try {
            await holder.query('BEGIN');
            await holder.query(
              `SELECT 1 FROM north_star_module.${escapeIdentifier(table)} WHERE record_id = $1 FOR NO KEY UPDATE`,
              [north.recordId],
            );
            const changing = outcome(
              world.invoke('custom_visit_update', {
                recordId: edge.recordId,
                expectedRevision: edge.revision,
                patch: { [v('status')]: 'Done' },
              }),
            );
            await lockWaiters(pool, 1).catch(() =>
              assert.fail('a visit change did not wait on its order lock'),
            );
            await holder.query('COMMIT');
            settled = await changing;
          } finally {
            await holder.query('ROLLBACK').catch(() => undefined);
            holder.release();
          }
          assert.match(settled, /"outcome":"succeeded"/u, settled);
          assert.equal((await totals(north.recordId))[0], '2');

          // Grant in the order's company: the visits' read granted only in
          // South leaves North's total unreadable to the rule and withheld
          // on the page; granted in North, the rule decides again.
          const { tenantId, environmentId } = world.runtime.identity;
          const { permissionId, principalId } = await world.runtime.entry.run(
            manager,
            (view) =>
              Promise.resolve({
                permissionId: registeredSemanticQueryFromPinnedView(
                  view,
                  VISIT_LIST,
                )!.permissionId,
                principalId:
                  trustedContextForRequestRuntimeView(view).principalId,
              }),
          );
          const role = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
             VALUES ($1, $2, $3, 'g13-visit-reader')`,
            [tenantId, environmentId, role],
          );
          // Every existing grant of the visits' read is revoked; one role
          // holds it again, joined below in one company at a time.
          const revoked = await pool.query<{ resource_id: string }>(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                AND revoked_at IS NULL
            RETURNING resource_id`,
            [tenantId, environmentId, permissionId],
          );
          assert.ok(revoked.rowCount);
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants
               (tenant_id, environment_id, role_id, permission_id, resource_id)
             VALUES ($1, $2, $3, $4, $5)`,
            [
              tenantId,
              environmentId,
              role,
              permissionId,
              revoked.rows[0]!.resource_id,
            ],
          );
          const membership = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_memberships
               (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [tenantId, environmentId, membership, principalId, role, south],
          );
          assert.match(
            await outcome(update(current, { [o('hour_limit')]: '1' })),
            /MODULE_VALIDATION_OPERAND_UNREADABLE/u,
            "a grant in another company read the order's total",
          );
          const page = await get(north.recordId, COMPANY);
          assert.ok(
            !Object.hasOwn(page.records[0]!.values, RECENT_HOURS) &&
              page.records[0]!.withheldFieldIds?.includes(RECENT_HOURS),
            `a total over visits the reader cannot read was shown: ${JSON.stringify(page.records[0])}`,
          );
          await pool.query(
            `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
              WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`,
            [tenantId, environmentId, membership, COMPANY],
          );
          assert.match(
            await outcome(update(current, { [o('hour_limit')]: '1' })),
            /MODULE_VALIDATION_REFUSED/u,
            "a grant in the order's own company did not let the rule decide",
          );

          // B3: the visits' read granted in North, but North's company read
          // scope denied: the rule cannot read the visits a get could not
          // show, so a limit that covers them (10 >= 9) is still refused as
          // unreadable; with the scope granted again it is accepted.
          const scopeGrants = await pool.query<{ role_id: string }>(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                AND revoked_at IS NULL
            RETURNING role_id`,
            [tenantId, environmentId, LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID],
          );
          assert.ok(scopeGrants.rowCount);
          assert.match(
            await outcome(update(current, { [o('hour_limit')]: '10' })),
            /MODULE_VALIDATION_OPERAND_UNREADABLE/u,
            "a rule read visits outside the writer's company read scope",
          );
          // The grant key is (role, permission): the revoked rows return.
          await pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                AND role_id = ANY($4::uuid[])`,
            [
              tenantId,
              environmentId,
              LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
              scopeGrants.rows.map((grant) => grant.role_id),
            ],
          );
          const scoped = await update(current, { [o('hour_limit')]: '10' });
          assert.equal(scoped.outcome, 'succeeded', JSON.stringify(scoped));
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'G13 fix round B2: a templated create whose member and entered lines exceed its allowed lines is refused before commit; within them it commits and counts both',
  { timeout: 900_000 },
  async () => {
    await withRental(
      'filtered-aggregates-template',
      { template: true, maximumLines: 200, lineCount: true },
      async (world, _pool, install) => {
        // The binding is activated through the Customize service, whose
        // admission has the verifier connection template verification needs.
        const opened = await openCustomizeService({
          databaseUrl: install.databaseUrl,
          tenantSlug: 'filtered-aggregates-template',
          compiledApplication: install.compiledApplication as never,
        });
        try {
          const offers = (await opened.service.targets()).templateBindings!;
          const offer = offers.find(
            (entry) => entry.frame.formId === TEMPLATE_FORM,
          );
          assert.ok(offer, 'the rental form offers no template binding');
          const drafted = await opened.service.draft(
            draftTemplateBinding(offers, {
              formId: TEMPLATE_FORM,
              contextId: null,
              required: false,
              lifecycle: 'active',
              fields: offer.columns.map((column) => ({
                fieldId: column.fieldId,
                copyEligible: true,
              })),
            }),
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await opened.service.approve(drafted.patchId);
          await opened.service.activate(drafted.patchId);
        } finally {
          await opened.close();
        }
        const library = world.runtime.recordTemplates;
        const run = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
          world.runtime.entry.run(manager, work);
        const target = { company: COMPANY, form: TEMPLATE_FORM };
        const review = await run((view) =>
          library.review(view, target, null, 0, {
            version: 1,
            label: 'Standard hire',
            columns: [{ fieldId: l('item'), caption: 'Item' }],
            members: [
              {
                key: 'delivery',
                kind: 'row',
                caption: 'Delivery',
                cells: { [l('item')]: 'Delivery' },
              },
            ],
          }),
        );
        const published = await run((view) =>
          library.publish(view, review.reviewId, review.digest),
        );
        await run((view) =>
          library.assign(view, target, 'wholeType', 0, published.revisionId),
        );
        // One template member and one entered line: two lines.
        const create = async (allowed: string) => {
          const input = {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            relations: {},
            values: {
              [h('name')]: `Templated hire ${allowed}`,
              [h('currency')]: 'USD',
              [ALLOWED_LINES]: allowed,
            },
            templateLines: [
              {
                recordId: randomUUID(),
                values: {
                  [l('item')]: 'Excavator',
                  [l('days')]: '2',
                  [l('daily_rate')]: '15',
                },
              },
            ],
          };
          const key = randomUUID();
          await run((view) =>
            library.prepareCreate(view, TEMPLATE_FORM, key, input),
          );
          return {
            input,
            result: world.invoke('custom_rental_contract_create', input, {
              idempotencyKey: key,
            }),
          };
        };
        const over = await create('1');
        assert.match(
          await outcome(over.result),
          /^MODULE_VALIDATION_REFUSED /u,
          'a create with two lines committed under one allowed line',
        );
        const within = await create('2');
        const committed = await within.result;
        assert.equal(committed.outcome, 'succeeded', JSON.stringify(committed));
        const page = await arrange(world).header(within.input.recordId);
        assert.equal(
          canonical(page.values[LINE_COUNT]),
          '2',
          JSON.stringify(page),
        );
      },
    );
  },
);

test('G13 fix round B6: a count of inventory movements (which the posting writer inserts itself) never reaches an install: the release refuses to compile', () => {
  const authored = workOrderAuthored();
  (authored.rollups as Record<string, unknown>[]).push({
    schemaVersion: 'v6',
    fieldId: `${NS}:field.inventory_transaction_line_movement_count`,
    entityId: `${NS}:entity.inventory_transaction_line`,
    label: 'Movements',
    relationId: `${NS}:relation.inventory_movement_transaction_line`,
    operator: 'count',
    maximumLines: 1,
    materialize: 'onRead',
  });
  const compiled = compileWorkOrders(authored);
  assert.ok(compiled.status === 'failed', 'a movement count compiled');
  assert.match(
    JSON.stringify(compiled.diagnostics),
    /records the server writes itself/u,
  );
});
