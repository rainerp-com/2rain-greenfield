// postgres-suite: postgres-211 (estimate 253 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { randomUUID } from 'node:crypto';
import {
  withArchivedCustomizationRuntime,
  assertArchivedTenantEnvelope,
  archivedRuntimeRead,
} from '../helpers/archived-customization-runtime.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  bookingServiceUse,
  BOOKING_EXACT_SET_OPERATION_READER,
} from '../../packages/canonical-model/src/booking.js';
import { serviceUseCoverage } from '../../packages/domain/src/billing/service-use.js';
import { surfaceHref } from '../../apps/web/src/component-registry.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { ids as stockIds, openingStock } from '../agent/arrange.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { businesses, id } from '../helpers/dispatch-definition.js';
import { withDispatchDay, manager } from '../helpers/dispatch-journey.js';

test('the operating assistant waits for the dispatcher to approve all five positions', async () => {
  await withDispatchDay(
    businesses[0]!,
    async ({
      app,
      definition,
      admin,
      calendar,
      owner,
      ids,
      databaseUrl,
      url,
    }) => {
      const { job } = definition;
      const hours = [
        ['08:00', '11:00'],
        ['08:00', '11:00'],
        ['07:30', '11:30'],
        ['08:30', '10:30'],
        ['08:30', '10:30'],
      ];
      const members = ids.map((resourceId, i) => {
        const [start, end] = hours[i]!.map((h) => '2030-11-04T' + h);
        return {
          operationId: id('operation', job + '_hold_' + i),
          recordId: owner.recordId,
          expectedOwnerRevision: owner.revision,
          resourceId,
          quantity: '1',
          interval: { kind: 'time', start: start!, end: end! },
          reviewed: { start: start + ':00-05:00', end: end + ':00-05:00' },
        };
      });
      const count = async () =>
        (
          await admin.query<{ n: number }>(
            'SELECT count(*)::int AS n FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key) WHERE o.record_id=$1',
            [owner.recordId],
          )
        ).rows[0]!.n;
      const recordUrl = await app.runtime.entry.run(
        { headers: manager },
        async (view) => {
          const { surfaces } = readCompiledSurfaceManifest(view);
          const record = surfaces.find(
            (r) =>
              r.surfaceId ===
              definition.desk.calendarResourceRows.body.recordSurfaceId,
          )!;
          return new URL(
            surfaceHref(record, owner.recordId, false, {
              view,
              legalEntitySelection: [COMPANY],
            }),
            url,
          );
        },
      );
      const task = async (fields: Record<string, string>) => {
        const response = await fetch(recordUrl, {
          method: 'POST',
          headers: { ...manager, origin: recordUrl.origin },
          body: new URLSearchParams(fields),
        });
        const html = await response.text();
        assert.equal(response.status, 200, html.slice(-1600));
        return html;
      };
      const holdId = id('operation', job + '_set_hold'),
        confirmId = id('operation', job + '_set_confirm');
      const open = await fetch(recordUrl, { headers: manager });
      assert.equal(open.status, 200);
      assert.match(
        await open.text(),
        /name="bookingSet"[^>]*>Hold resources</u,
      );
      const fresh = await task({ bookingSet: holdId, day: '2030-11-04' });
      assert.equal((fresh.match(/<fieldset>/gu) ?? []).length, 5);
      assert.ok(!fresh.includes(confirmId));
      for (const consent of [false, true]) {
        let asked = 0;
        const assistant = new OperationsAgentSession({
          immediateEdits: firstPartyImmediateEdits(),
          runtime: app.runtime,
          personHeaders: manager,
          companyId: COMPANY,
          businessCalendar: {
            timeZone: 'America/New_York',
            businessDayBoundary: '00:00',
          },
          autoApproveReversible: true,
          approve: async (plan) => {
            asked++;
            assert.match(JSON.stringify(plan), /07:30/u);
            return consent;
          },
        });
        const seen = await assistant.call('erp_query', {
          queryId: id('query', job + '_get'),
          arguments: { recordId: owner.recordId },
        });
        assert.equal(seen.isError, false, JSON.stringify(seen.content));
        const plan = await assistant.call('erp_plan', {
          intents: [
            {
              operationId: id('operation', job + '_set_hold'),
              target: owner.recordId,
              arguments: {
                companyId: COMPANY,
                calendar: { id: calendar, version: 1 },
                members,
              },
            },
          ],
        });
        assert.equal(plan.isError, false, JSON.stringify(plan.content));
        assert.equal(assistant.approvals[0]?.riskClass, 'needsYes');
        assert.equal(
          asked,
          1,
          'the assistant skipped the dispatcher’s decision',
        );
        assert.equal(await count(), 0);
        const result = await assistant.call('erp_execute', {
          planId: (plan.content as { planId: string }).planId,
          executionIdempotencyKey: 'dispatch-' + String(consent),
        });
        assert.equal(result.isError, !consent, JSON.stringify(result.content));
        assert.equal(await count(), consent ? 5 : 0);
      }
      const current = await task({ bookingSet: holdId, day: '2030-11-04' });
      assert.ok(
        current.includes(confirmId),
        'the held group must offer its Confirm Task',
      );
      const taskButton = (operationId: string) =>
        '<button name="bookingSet" value="' + operationId + '">';
      const before = await (
        await fetch(recordUrl, { headers: manager })
      ).text();
      assert.ok(
        before.includes(taskButton(holdId)),
        'the job must offer Hold resources before its grant is revoked',
      );
      for (const setOperation of [holdId, confirmId])
        assert.ok(
          !before.includes('name="operationId" value="' + setOperation + '"'),
          'a set operation must not also render as a bare command without its members',
        );
      await admin.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE tenant_id=$1 AND permission_id=$2',
        [app.runtime.identity.tenantId, id('permission', job + '_set_hold')],
      );
      const independent = await fetch(recordUrl, { headers: manager });
      assert.equal(independent.status, 200);
      const recordActions = await independent.text();
      assert.ok(
        recordActions.includes(taskButton(confirmId)),
        'Confirm disappeared when only the Hold grant was revoked',
      );
      assert.ok(
        !recordActions.includes('value="' + holdId + '"'),
        'Hold is still offered after its grant was revoked',
      );
      const groupId = (
        await admin.query(
          'SELECT DISTINCT c.group_id FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key) WHERE o.record_id=$1',
          [owner.recordId],
        )
      ).rows[0]!.group_id as string;
      const reviewed = await task({
        bookingSet: confirmId,
        groupId,
        day: '2030-11-04',
        review: 'yes',
      });
      assert.match(reviewed, /Approve Confirm resources/u);
      const decode = (value: string) =>
        value
          .replaceAll('&quot;', '"')
          .replaceAll('&#39;', "'")
          .replaceAll('&amp;', '&');
      const submitted = Object.fromEntries(
        [
          ...reviewed.matchAll(
            /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
          ),
        ].map((m) => [m[1]!, decode(m[2]!)]),
      );
      assert.match(await task(submitted), /Resources confirmed/u);
      // A swap on the truck moves the member; every reader shows the replacement only.
      const world = worldOver(
        app.runtime,
        'booking-serving',
        databaseUrl,
        'booking-serving',
      );
      const truckType = definition.types[businesses[0]!.positions[2]!]!;
      const replacement = randomUUID();
      const created = await world.invoke(truckType + '_create', {
        recordId: replacement,
        values: {
          [id('field', truckType + '_name')]: 'T-14',
          [id('field', truckType + '_condition')]: id(
            'option',
            truckType + '_condition_ready',
          ),
        },
        relations: {},
      });
      assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
      const truck = (
        await admin.query<{ booking_id: string; revision: number }>(
          'SELECT c.booking_id,c.revision FROM platform.booking_commitments c JOIN platform.booking_resources d USING(resource_key) WHERE c.group_id=$1 AND d.record_id=$2',
          [groupId, ids[2]],
        )
      ).rows[0]!;
      const swapped = await world.invoke(job + '_swap_2', {
        recordId: owner.recordId,
        expectedRevision: owner.revision,
        arguments: {
          bookingId: truck.booking_id,
          bookingRevision: truck.revision,
          replacementResourceId: replacement,
        },
      });
      assert.equal(swapped.outcome, 'succeeded', JSON.stringify(swapped));
      const cancelTask = await task({
        bookingSet: id('operation', job + '_set_cancel'),
        groupId,
        day: '2030-11-04',
      });
      assert.ok(
        cancelTask.includes('T-14') && !cancelTask.includes('T-12'),
        'the Cancel Task still shows the swapped-out truck',
      );
      await withArchivedCustomizationRuntime(
        '9ea9f5a4e4a04b356a3f12db0dd1cb8b95429f6c',
        async (run) => {
          await assertArchivedTenantEnvelope(run);
          const refused = await archivedRuntimeRead(run, {
            databaseUrl,
            identity: app.runtime.identity,
          });
          assert.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
          assert.match(
            refused.message ?? '',
            new RegExp(
              'operation-catalog requires version ' +
                BOOKING_EXACT_SET_OPERATION_READER,
              'u',
            ),
          );
        },
      );
    },
    'exactSet',
  );
});

test('repair dispatch preserves the pump rental, billable time, stock and ledger through retry', async () => {
  await withDispatchDay(
    businesses[0]!,
    async ({
      app,
      admin,
      databaseUrl,
      definition,
      owner,
      subject,
      ids,
      calendar,
    }) => {
      const { job, sources } = definition;
      const world = worldOver(
        app.runtime,
        'booking-serving',
        databaseUrl,
        'booking-serving',
      );
      const rental = await world.create(
        job,
        { name: 'Pump rental' },
        { station: subject },
      );
      const rentalSlot = id('slot', job + '_rental');
      await admin.query(
        'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
      );
      await admin.query(
        "INSERT INTO public.booking_test_clock VALUES ('2025-02-11T11:00Z')",
      );
      await admin.query(
        'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
      );
      const rent = async (
        verb: string,
        args: Record<string, string | number | Record<string, string>>,
      ) => {
        const result = await world.invoke(job + '_rental_' + verb, {
          recordId: rental.recordId,
          expectedRevision: rental.revision,
          arguments: args,
        });
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.capabilityResult as {
          bookingId: string;
          revision: number;
          state: string;
        };
      };
      const held = await rent('hold', {
        resourceId: subject,
        quantity: '1',
        interval: {
          kind: 'time',
          start: '2025-02-11T12:00',
          end: '2030-12-11T13:00',
        },
      });
      const booked = await rent('confirm', {
        bookingId: held.bookingId,
        bookingRevision: held.revision,
      });
      await admin.query(
        "UPDATE public.booking_test_clock SET instant='2025-02-11T12:00Z'",
      );
      const started = await rent('start', {
        bookingId: booked.bookingId,
        bookingRevision: booked.revision,
      });
      assert.equal(started.state, 'inUse');
      await admin.query(
        "UPDATE public.booking_test_clock SET instant='2025-02-11T13:00Z'",
      );
      const tables = await app.runtime.entry.run(
        { headers: manager },
        async (view) => {
          const res = await admin.query<{ physical: string; id: string }>(
            "SELECT value->>'entityId' AS id,value->>'physicalTableName' AS physical FROM jsonb_array_elements(north_star_internal.booking_projection($1,$2,$3,'storageTargetPayload')->'entities') WHERE value->>'entityId'=ANY($4::text[]) ORDER BY id",
            [
              app.runtime.identity.tenantId,
              app.runtime.identity.environmentId,
              view.release.releaseId,
              [
                id('entity', 'inventory_movement'),
                id('entity', 'posted_stock_balance'),
              ],
            ],
          );
          assert.equal(res.rowCount, 2);
          return res.rows.map((row) => {
            assert.match(row.physical, /^[a-z_][a-z0-9_]{0,62}$/u);
            return 'north_star_module."' + row.physical + '"';
          });
        },
      );
      const snapshot = async () => {
        const usage = await app.runtime.entry.run(
          { headers: manager },
          async (view) => {
            const result = await app.runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: id('query', job + '_usage'),
              arguments: {
                recordId: rental.recordId,
                [id('parameter', job + '_get_legal_entity_scope')]: COMPANY,
                usage: {
                  from: '2025-02-11T12:00:00Z',
                  until: '2025-02-11T13:00:00Z',
                },
              },
            });
            assert.equal(result.outcome, 'exact', JSON.stringify(result));
            return serviceUseCoverage(
              {
                snapshot: bookingServiceUse(
                  result.records[0]!.values[id('metric', job + '_usage')],
                ),
                subjectId: rentalSlot,
                owner: {
                  entityId: rental.entityId,
                  recordId: rental.recordId,
                  companyId: COMPANY,
                },
              },
              'each',
              '2025-02-11T13:00:00Z',
            );
          },
        );
        const rentalBooking = (
          await admin.query(
            'SELECT to_jsonb(c) AS fact FROM platform.booking_commitments c WHERE booking_id=$1',
            [started.bookingId],
          )
        ).rows;
        assert.equal(rentalBooking.length, 1);
        return {
          rentalBooking,
          usage,
          financial: await Promise.all(
            [
              ...tables,
              'platform.inventory_movement_facts',
              'platform.ledger_entries',
              'platform.ledger_lines',
              'platform.ledger_balances',
            ].map(
              async (table) =>
                (
                  await admin.query(
                    'SELECT to_jsonb(r) AS fact FROM ' +
                      table +
                      ' r WHERE tenant_id=$1 ORDER BY to_jsonb(r)::text',
                    [app.runtime.identity.tenantId],
                  )
                ).rows,
            ),
          ),
        };
      };
      const stock = stockIds();
      await openingStock(world, stock.notebook, stock.calgary, '4');
      const books = await admin.connect();
      try {
        await books.query('BEGIN');
        await books.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
          [app.runtime.identity.tenantId, app.runtime.identity.environmentId],
        );
        await books.query(
          'SELECT north_star_internal.ledger_provision_company($1)',
          [COMPANY],
        );
        const {
          rows: [scope],
        } = await books.query<{ start: string | null; day: string }>(
          'SELECT books_start::text AS start,greatest(CURRENT_DATE,books_start,closed_through+1)::text AS day FROM platform.ledger_companies WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3',
          [
            app.runtime.identity.tenantId,
            app.runtime.identity.environmentId,
            COMPANY,
          ],
        );
        assert.ok(scope);
        if (!scope.start)
          await books.query(
            'SELECT north_star_internal.ledger_set_books_start($1,$2)',
            [COMPANY, scope.day],
          );
        const cash = randomUUID(),
          revenue = randomUUID();
        for (const [account, code, role] of [
          [cash, '9111', 'cash'],
          [revenue, '9112', 'revenue'],
        ]) {
          await books.query(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [
              COMPANY,
              account,
              code,
              'northstar.ledger:role.' + role,
              'Rental ' + role,
            ],
          );
        }
        await books.query(
          "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)",
          [
            randomUUID(),
            COMPANY,
            { civil: scope.day },
            JSON.stringify([
              { accountId: cash, side: 'D', amount: 1500 },
              { accountId: revenue, side: 'C', amount: 1500 },
            ]),
            { operationReceiptId: randomUUID(), entryOrdinal: 1 },
          ],
        );
        await books.query('COMMIT');
      } catch (error) {
        await books.query('ROLLBACK');
        throw error;
      } finally {
        books.release();
      }
      const before = await snapshot();
      assert.ok(
        before.financial[0]!.length && before.financial[1]!.length,
        'stock movements and posted balances must exist',
      );
      // Only document stock (0099-0104) writes platform movement facts; this
      // journey's movements are the module rows asserted above. Pin the
      // emptiness so the comparison below is never silently vacuous.
      assert.equal(
        before.financial[2]!.length,
        0,
        'platform inventory movement facts appeared; compare them non-vacuously',
      );
      assert.ok(
        before.financial[3]!.length &&
          before.financial[4]!.length &&
          before.financial[5]!.length,
        'posted journal entries, lines and balances must exist',
      );
      assert.ok(
        before.usage.bands[0]?.intervals.length,
        'the rented pump must have billable use before dispatch',
      );
      assert.ok(!ids.includes(subject));
      const hours = [
        ['08:00', '11:00'],
        ['08:00', '11:00'],
        ['07:30', '11:30'],
        ['08:30', '10:30'],
        ['08:30', '10:30'],
      ];
      const group = async (
        verb: string,
        args: Parameters<typeof world.invoke>[1],
        key = randomUUID(),
      ) => {
        const result = await world.invoke(
          job + '_set_' + verb,
          {
            recordId: owner.recordId,
            expectedRevision: owner.revision,
            arguments: args,
          },
          { idempotencyKey: key },
        );
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        assert.deepEqual(
          await snapshot(),
          before,
          'dispatch changed rental or financial evidence',
        );
        return result.capabilityResult as {
          groupId: string;
          members: {
            slotId: string;
            bookingId: string;
            revision: number;
            state: string;
          }[];
        };
      };
      const proposal = {
        companyId: COMPANY,
        calendar: { id: calendar, version: 1 },
        members: ids.map((resourceId, i) => {
          const [start, end] = hours[i]!.map((h) => '2030-11-04T' + h);
          return {
            operationId: id('operation', job + '_hold_' + i),
            recordId: owner.recordId,
            expectedOwnerRevision: owner.revision,
            resourceId,
            quantity: '1',
            interval: { kind: 'time', start: start!, end: end! },
            reviewed: { start: start + ':00-05:00', end: end + ':00-05:00' },
          };
        }),
      };
      let state = await group('hold', proposal);
      for (const verb of ['confirm', 'cancel']) {
        const key = randomUUID(),
          args = {
            companyId: COMPANY,
            groupId: state.groupId,
            members: state.members.map((m) => ({
              recordId: owner.recordId,
              expectedOwnerRevision: owner.revision,
              operationId: id(
                'operation',
                job +
                  '_' +
                  verb +
                  '_' +
                  sources.findIndex((s) => s.slotId === m.slotId),
              ),
              bookingId: m.bookingId,
              bookingRevision: m.revision,
            })),
          };
        state = await group(verb, args, key);
        if (verb === 'cancel')
          assert.deepEqual(await group(verb, args, key), state);
      }
      const evidence = await admin.query(
        "SELECT h.revision,count(*)::int AS members,count(DISTINCT h.receipt_id)::int AS receipts FROM platform.booking_history h JOIN platform.booking_receipts r USING(tenant_id,environment_id,receipt_id) WHERE h.after_fact->>'group_id'=$1 GROUP BY h.revision ORDER BY h.revision",
        [state.groupId],
      );
      assert.deepEqual(
        evidence.rows,
        [1, 2, 3].map((revision) => ({ revision, members: 5, receipts: 1 })),
      );
    },
    'repair',
  );
});
