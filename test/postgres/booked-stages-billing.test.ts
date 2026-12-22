// postgres-suite: postgres-196 (estimate 170 s)
/**
 * BOOKED-STAGES-1 (review round 1, B1) on PostgreSQL: the hours really used
 * differ from the dates of a contracted record. Generate charges refuses and
 * names the way back; "Change the contract" is refused while the unit is out,
 * and once it is back the record is corrected, approved and contracted again
 * and the time is billed once. Closing says what is not billed yet.
 * Booking's decision clock is held by the test, as in
 * billing-binding-possession.test.ts; the approval is the asker's own.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg from 'pg';

import { hoursNotBillable } from '../../apps/web/src/booking-billing-hours.js';
import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import {
  applyCustomizationPatches,
  draftBookedRecord,
  draftPriceRule,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const ZONE = 'America/Edmonton';
const WAY =
  /It cannot be edited in its present stage: press “Change the contract” first\./u;
type Booking = { bookingId: string; revision: number; state: string };

/** Wall time in the business zone, `days` from today at `hour`. */
const wall = (days: number, hour: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: ZONE,
    dateStyle: 'short',
  }).format(new Date(Date.now() + days * 86_400_000)) +
  `T${String(hour).padStart(2, '0')}:00`;

test(
  'hours that differ from a contracted record are billed once it is changed, approved and contracted again',
  { timeout: 1_200_000 },
  async (t) => {
    await withCustomerLink('booked-stages-billing', async (f) => {
      const base = JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as Record<string, unknown>;
      /** One booked type with stages and its day price, live; its local ID. */
      const design = async (
        label: string,
        booked: string,
        early: 'actualEnd' | 'agreedEnd',
      ) => {
        const local = `custom_${label.toLowerCase()}`;
        const record = draftBookedRecord(base, {
          label,
          customer: { target: id('entity.party'), label: 'Customer' },
          booked: { newLabel: booked },
          stages: true,
          approval: { requesterMayDecide: true },
        });
        const made = applyCustomizationPatches(base, [record], undefined, true);
        assert.ok(made.status === 'applied', JSON.stringify(made));
        const price = draftPriceRule(made.authored, {
          record: id('entity.' + local),
          name: `${label} rate`,
          unit: 'day',
          schedule: 'end',
          currency: 'CAD',
          customer: id(`relation.${local}_customer`),
          currencyField: id(`field.${local}_currency`),
          start: id(`field.${local}_starts_at`),
          end: id(`field.${local}_ends_at`),
          zone: ZONE,
          slot: id(`slot.${local}_${booked.toLowerCase()}`),
          early,
          invoice: {
            newLabel: `${label} invoice`,
            prefix: label.slice(0, 2).toUpperCase(),
          },
        });
        const parts = (patch: CustomizationPatch) =>
          (patch as Extract<CustomizationPatch, { kind: 'changeSet' }>).patches;
        await f.live({
          kind: 'changeSet',
          patches: [...parts(record), ...parts(price)],
        });
        return local;
      };
      const visit = await design('Visit', 'Tool', 'actualEnd');
      const trip = await design('Trip', 'Van', 'agreedEnd');

      const { tenantId, environmentId } = f.staff;
      for (const local of [visit, trip])
        await f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [
            tenantId,
            environmentId,
            f.principalId,
            id(`permission.${local}_approve_approve`),
            id('entity.' + local),
          ],
        );
      await f.pool.query(
        'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
      );
      await f.pool.query(
        'INSERT INTO public.booking_test_clock VALUES (now())',
      );
      await f.pool.query(
        'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
      );
      const instantOf = async (civil: string) =>
        (
          await f.pool.query<{ at: Date }>(
            'SELECT ($1::timestamp AT TIME ZONE $2) AS at',
            [civil, ZONE],
          )
        ).rows[0]!.at;
      const clock = async (civil: string, minutes = 0) =>
        f.pool.query('UPDATE public.booking_test_clock SET instant=$1', [
          new Date((await instantOf(civil)).getTime() + minutes * 60_000),
        ]);

      const world = f.world;
      const revisionOf = async (local: string, record: string) =>
        (await world.read(local, record)).revision;
      const invoke = async (
        operation: string,
        local: string,
        record: string,
        more: Record<string, ImmutableJsonValue> = {},
      ) =>
        world.invoke(operation, {
          recordId: record,
          expectedRevision: await revisionOf(local, record),
          ...more,
        });
      const said = (run: Promise<{ outcome: string }>) =>
        run.then(
          (r) => r.outcome,
          (e: Error & { code?: string }) => `${String(e.code)}: ${e.message}`,
        );
      const move = (local: string, record: string, action: string) =>
        said(invoke(`${local}_action_${action}`, local, record));
      const at = (civil: string) => ({
        schemaVersion: DATE_TIME_VALUE_VERSION,
        civil,
      });
      const edit = (
        local: string,
        record: string,
        field: string,
        value: ImmutableJsonValue,
      ) =>
        said(
          invoke(`${local}_update`, local, record, {
            patch: { [id(`field.${local}_${field}`)]: value },
          }),
        );
      const make = async (
        local: string,
        name: string,
        from: string,
        to: string,
      ) =>
        (
          await world.create(
            local,
            {
              name,
              currency: 'CAD',
              starts_at: at(from),
              ends_at: at(to),
            },
            { customer: f.morgan },
          )
        ).recordId;
      const contract = async (local: string, record: string) => {
        const login = new URL(f.databaseUrl);
        login.username = 'north_star_runtime';
        const pool = new pg.Pool({ connectionString: login.href });
        try {
          const approvals = new PostgresMoveApprovalService(pool);
          const context = await new AuthenticatedRequestEntryAdapter(
            async () => ({
              tenantId,
              environmentId,
              principalId: f.principalId,
            }),
          ).enter({});
          const target = {
            operationId: id(`operation.${local}_action_approve`),
            recordId: record,
          };
          const expectedRevision = await revisionOf(local, record);
          const approvalId = await f.app.runtime.entry.run({}, (view) =>
            approvals.request(view, context, { ...target, expectedRevision }),
          );
          assert.equal(
            await f.app.runtime.entry.run({}, (view) =>
              approvals.decide(view, context, {
                ...target,
                approvalId,
                decision: 'APPROVED',
              }),
            ),
            'decided',
          );
        } finally {
          await pool.end();
        }
        assert.equal(await move(local, record, 'approve'), 'succeeded');
        assert.equal(await move(local, record, 'contract'), 'succeeded');
      };
      const publish = async (local: string, rate: string) => {
        const record = await make(local, 'Price', wall(-20, 9), wall(-19, 9));
        const query = id(`query.${local}_get`);
        const plan = await f.app.runtime.entry.run({}, (view) => {
          const [found] = f.app.runtime.ratePrices.plans(view, query);
          assert.ok(found, 'the record page offers no price');
          const drafted = f.app.runtime.ratePrices.propose(
            view,
            query,
            found.planId,
            { price: rate },
            '2026-01-01',
            randomUUID(),
          );
          assert.ok('text' in drafted, JSON.stringify(drafted));
          return Promise.resolve({ ...found, text: drafted.text });
        });
        await invoke(`${local}_update`, local, record, {
          patch: { [plan.termsFieldId]: plan.text },
        });
        const published = await invoke(
          plan.publishOperationId.split(':operation.')[1]!,
          local,
          record,
        );
        assert.equal(published.outcome, 'succeeded');
      };
      await publish(visit, '45');
      await publish(trip, '45');

      const press = async (
        local: string,
        role: string,
        record: string,
        verb: string,
        args: Record<string, ImmutableJsonValue>,
      ) =>
        (
          await invoke(`${local}_${role}_${verb}`, local, record, {
            arguments: args,
          })
        ).capabilityResult as unknown as Booking;
      const step = (b: Booking) => ({
        bookingId: b.bookingId,
        bookingRevision: b.revision,
      });
      /** Held and confirmed for the record's own hours, then changed. */
      const booked = async (
        local: string,
        role: string,
        record: string,
        own: readonly [string, string],
        real: readonly [string, string],
      ) => {
        const unit = (await world.create(`custom_${role}`, { name: 'Unit' }))
          .recordId;
        const interval = ([start, end]: readonly [string, string]) => ({
          kind: 'time',
          start,
          end,
        });
        await clock(real[0] < own[0] ? real[0] : own[0], -60);
        const held = await press(local, role, record, 'hold', {
          resourceId: unit,
          quantity: '1',
          interval: interval(own),
        });
        const confirmed = await press(
          local,
          role,
          record,
          'confirm',
          step(held),
        );
        return press(local, role, record, 'change_interval', {
          ...step(confirmed),
          interval: interval(real),
        });
      };
      const outAndBack = async (
        local: string,
        role: string,
        record: string,
        booking: Booking,
        out: string,
        back: string,
      ) => {
        await clock(out);
        const used = await press(local, role, record, 'start', {
          ...step(booking),
          reason: null,
        });
        assert.match(
          await move(local, record, 'change_the_contract'),
          /MODULE_MOVE_BOOKINGS_OPEN/u,
          'the contract is changed while the unit is out',
        );
        await clock(back);
        await press(local, role, record, 'return', {
          ...step(used),
          reason: null,
        });
      };
      const generate = async (local: string, record: string) => {
        const operation = await f.app.runtime.entry.run({}, (view) => {
          const { billingPlans } = view.projections.surface.payload as {
            readonly billingPlans: readonly {
              readonly bindings?: {
                readonly agreedInterval?: { readonly startFieldId: string };
                readonly drafts?: { readonly generateOperationId: string };
              };
            }[];
          };
          return Promise.resolve(
            billingPlans.find(
              ({ bindings }) =>
                bindings?.agreedInterval?.startFieldId ===
                id(`field.${local}_starts_at`),
            )!.bindings!.drafts!.generateOperationId,
          );
        });
        return said(invoke(operation.split(':operation.')[1]!, local, record));
      };
      const billed = async (record: string) =>
        (
          await f.pool.query<{ cents: string }>(
            `SELECT l.cents::text AS cents FROM platform.billing_charge_lines l
               JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
              WHERE s.service_record=$1 ORDER BY l.line_id`,
            [record],
          )
        ).rows.map((row) => row.cents);
      const warned = async (
        local: string,
        role: string,
        record: string,
        hours: readonly [string, string],
      ) => {
        const row = await world.read(local, record);
        const [start, end] = await Promise.all(hours.map(instantOf));
        return f.app.runtime.entry.run({}, (view) =>
          Promise.resolve(
            hoursNotBillable(
              view,
              { entityId: id('entity.' + local), values: row.values },
              id(`slot.${local}_${role}`),
              { start: start!.getTime(), end: end!.getTime() },
            ),
          ),
        );
      };

      await t.test(
        'picked up an hour early: refused, changed, then billed once',
        async () => {
          const own = [wall(-8, 9), wall(-5, 9)] as const;
          const real = [wall(-8, 8), wall(-5, 9)] as const;
          const record = await make(visit, 'Early', ...own);
          assert.equal(
            await warned(visit, 'tool', record, real),
            null,
            'a quote',
          );
          await contract(visit, record);
          assert.match(
            (await warned(visit, 'tool', record, real)) ?? 'not said',
            /^The record starts at .*09:00\. These hours can be billed only after the record is changed: press “Change the contract” once it is back\.$/u,
          );
          assert.equal(await warned(visit, 'tool', record, own), null);
          const booking = await booked(visit, 'tool', record, own, real);
          await outAndBack(
            visit,
            'tool',
            record,
            booking,
            real[0],
            wall(-7, 8),
          );
          const refusal = await generate(visit, record);
          assert.match(refusal, /billing\.possessionBeforeStart: /u);
          assert.match(refusal, WAY);
          assert.deepEqual(await billed(record), []);

          assert.equal(
            await move(visit, record, 'change_the_contract'),
            'succeeded',
            'the contract cannot be changed',
          );
          assert.match(
            await move(visit, record, 'approve'),
            /MODULE_MOVE_APPROVAL_REQUIRED/u,
          );
          assert.equal(
            await edit(visit, record, 'starts_at', at(real[0])),
            'succeeded',
          );
          await contract(visit, record);
          // Closing now would leave the time unbilled: the page says so.
          const page = new URL('/', f.app.baseUrl);
          page.searchParams.set('surface', id(`surface.${visit}_detail`));
          page.searchParams.set('record', record);
          page.searchParams.set(
            id(`parameter.${visit}_get_legal_entity_scope`),
            company,
          );
          const closing = async () => {
            const answer = await fetch(page, {
              method: 'POST',
              redirect: 'manual',
              headers: {
                origin: page.origin,
                cookie: 'northstar-demo-actor=manager',
              },
              body: new URLSearchParams({
                operationId: id(`operation.${visit}_action_close`),
                recordId: record,
                expectedRevision: String(await revisionOf(visit, record)),
              }),
            });
            return answer.text();
          };
          assert.match(
            await closing(),
            /Not billed yet: CAD 45\.00 before tax\. Generate charges first, or after this\. You can still confirm\./u,
          );
          assert.equal(await generate(visit, record), 'succeeded');
          assert.deepEqual(await billed(record), ['4500']);
          assert.doesNotMatch(await closing(), /Not billed yet: CAD/u);
          assert.equal(await move(visit, record, 'close'), 'succeeded');
        },
      );

      await t.test(
        'extended, and charged until the agreed end: refused, changed, then billed once',
        async () => {
          const own = [wall(-8, 9), wall(-6, 9)] as const;
          const real = [wall(-8, 9), wall(-4, 9)] as const;
          const record = await make(trip, 'Longer', ...own);
          await contract(trip, record);
          assert.match(
            (await warned(trip, 'van', record, real)) ?? 'not said',
            /^The record ends at .*09:00\. If it comes back before the later of the two ends, these hours can be billed only after the record is changed/u,
          );
          const booking = await booked(trip, 'van', record, own, real);
          await outAndBack(trip, 'van', record, booking, real[0], wall(-5, 9));
          const refusal = await generate(trip, record);
          assert.match(refusal, /billing\.agreedEndDiffersFromBooking: /u);
          assert.match(refusal, WAY);
          assert.equal(
            await move(trip, record, 'change_the_contract'),
            'succeeded',
            'the contract cannot be changed',
          );
          assert.equal(
            await edit(trip, record, 'ends_at', at(real[1])),
            'succeeded',
          );
          await contract(trip, record);
          assert.equal(await generate(trip, record), 'succeeded');
          assert.deepEqual(await billed(record), ['18000']);
        },
      );
    });
  },
);
