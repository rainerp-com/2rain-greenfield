// postgres-suite: postgres-261 (estimate 270 s)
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

import { moveUnbilledWarning } from '../../apps/web/src/move-unbilled-warning.js';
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
import { onPoolOfOne } from '../helpers/pool-of-one.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const ZONE = 'America/Edmonton';
const WAY =
  /It cannot be edited in its present stage: press “Change the contract” first\./u;
const ONLY =
  /^SEMANTIC_OPERATION_INPUT_INVALID: Nothing was drafted\. Charges are generated only while this record is “Contracted” or “Closed”; it is /u;
const FROM_QUOTE =
  /it is “Quote”\. Press “Approve”, then “Contract” first, each with the approval or signature it asks for\.$/u;
const NOTHING_MORE =
  'After this nothing more can be billed for this record: not time that falls due later, and not a draft invoice that is not issued yet.';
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
      const approve = async (local: string, record: string) => {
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
      };
      const contract = async (local: string, record: string) => {
        await approve(local, record);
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
      const generateOf = async (local: string) => {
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
        return operation.split(':operation.')[1]!;
      };
      const generate = async (local: string, record: string) =>
        said(invoke(await generateOf(local), local, record));
      /** Refused in this stage, with the way on, and nothing drafted. */
      const notBilledHere = async (
        local: string,
        record: string,
        way: RegExp,
      ) => {
        const answer = await onPoolOfOne('a refused Generate charges', () =>
          generate(local, record),
        );
        assert.match(answer, ONLY, 'charges are generated in this stage');
        assert.match(answer, way);
        assert.deepEqual(await billed(record), []);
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
      const choosing = <V extends Parameters<typeof hoursNotBillable>[0]>(
        view: V,
        earlyHandOver: 'agreedStart' | 'handOver',
      ): V => {
        const { surface } = view.projections;
        const payload = structuredClone(surface.payload) as {
          billingPlans: { bindings?: { arrearsSource?: object } }[];
        };
        for (const { bindings } of payload.billingPlans)
          if (bindings?.arrearsSource)
            Object.assign(bindings.arrearsSource, { earlyHandOver });
        return {
          ...view,
          projections: {
            ...view.projections,
            surface: { ...surface, payload },
          },
        };
      };
      const warned = async (
        local: string,
        role: string,
        record: string,
        hours: readonly [string, string],
        free = false,
        /** EARLY-OUT-1: as if the rule said what an early hand-over charges. */
        earlyHandOver?: 'agreedStart' | 'handOver',
      ) => {
        const row = await world.read(local, record);
        const [start, end] = await Promise.all(hours.map(instantOf));
        return f.app.runtime.entry.run({}, (view) =>
          Promise.resolve(
            hoursNotBillable(
              earlyHandOver ? choosing(view, earlyHandOver) : view,
              { entityId: id('entity.' + local), values: row.values },
              id(`slot.${local}_${role}`),
              { start: start!.getTime(), end: end!.getTime() },
              free,
            ),
          ),
        );
      };

      const pageOf = (local: string, record: string) => {
        const page = new URL('/', f.app.baseUrl);
        page.searchParams.set('surface', id(`surface.${local}_detail`));
        page.searchParams.set('record', record);
        page.searchParams.set(
          id(`parameter.${local}_get_legal_entity_scope`),
          company,
        );
        return page;
      };
      /** What the page says before a person confirms the action. */
      const confirming = async (
        local: string,
        record: string,
        action: string,
      ) => {
        const page = pageOf(local, record);
        const answer = await fetch(page, {
          method: 'POST',
          redirect: 'manual',
          headers: {
            origin: page.origin,
            cookie: 'northstar-demo-actor=manager',
          },
          body: new URLSearchParams({
            operationId: id(`operation.${local}_action_${action}`),
            recordId: record,
            expectedRevision: String(await revisionOf(local, record)),
          }),
        });
        return answer.text();
      };

      /** The sentence for everybody, with no amount before it. */
      const onlyThatNothingMore = async (local: string, record: string) => {
        const page = await confirming(local, record, 'cancel_contract');
        assert.ok(
          page.includes(NOTHING_MORE),
          'cancelling does not say that nothing more can be billed',
        );
        assert.doesNotMatch(page, /Not billed yet: /u);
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
          for (const choice of ['agreedStart', 'handOver'] as const)
            assert.equal(
              await warned(visit, 'tool', record, real, false, choice),
              null,
              'a rule that bills an early hand-over says it cannot be billed',
            );
          assert.match(
            (await warned(visit, 'tool', record, real, true)) ?? 'not said',
            /press “Change the contract” now, or later once it is back\.$/u,
          );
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
          await notBilledHere(visit, record, FROM_QUOTE);
          await approve(visit, record);
          await notBilledHere(
            visit,
            record,
            /it is “Approved”\. Press “Contract” first, with the approval or signature it asks for\.$/u,
          );
          assert.equal(await move(visit, record, 'contract'), 'succeeded');
          // Closing now would leave the time unbilled: the page says so.
          const closing = () => confirming(visit, record, 'close');
          assert.match(
            await closing(),
            /Not billed yet: CAD 45\.00 before tax\. Generate charges first, or after this\. You can still confirm\./u,
          );
          // BATCH-258 (GENERATE-POOL-1): the limit and the quote are read on the
          // one connection the press holds, and the warning holds none.
          assert.match(
            await onPoolOfOne('confirming Cancel contract', () =>
              confirming(visit, record, 'cancel_contract'),
            ),
            /Not billed yet: CAD 45\.00 before tax\. .* After this nothing more can be billed/u,
          );
          assert.equal(
            await onPoolOfOne('Generate charges with a stage limit', () =>
              generate(visit, record),
            ),
            'succeeded',
          );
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
          // The choice about an early start says nothing about the end.
          assert.match(
            (await warned(
              trip,
              'van',
              record,
              [wall(-8, 8), real[1]],
              false,
              'handOver',
            )) ?? 'not said',
            /^The record ends at .*09:00\. /u,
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
          await notBilledHere(trip, record, FROM_QUOTE);
          await contract(trip, record);
          assert.equal(await generate(trip, record), 'succeeded');
          assert.deepEqual(await billed(record), ['18000']);
        },
      );

      await t.test(
        'Generate and Change the contract at the same moment: nothing is drafted from the Quote, then billed once',
        async () => {
          const own = [wall(-8, 9), wall(-5, 9)] as const;
          const record = await make(visit, 'Same moment', ...own);
          await contract(visit, record);
          const booking = await booked(visit, 'tool', record, own, own);
          await outAndBack(visit, 'tool', record, booking, own[0], wall(-7, 9));
          assert.match(
            await confirming(visit, record, 'cancel_contract'),
            /Not billed yet: CAD 45\.00 before tax\. Generate charges first and issue the invoice\. After this nothing more can be billed for this record: /u,
          );
          // The move waits first for the record's row, Generate behind it.
          const holder = await f.pool.connect();
          const waiting = async (count: number) => {
            for (let k = 0; k < 200; k += 1) {
              const { rows } = await f.pool.query<{ n: number }>(
                "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'",
              );
              if (rows[0]!.n >= count) return;
              await new Promise((done) => setTimeout(done, 50));
            }
            assert.fail(`${String(count)} requests never waited for the row`);
          };
          const table = (
            await f.pool.query<{ name: string }>(
              `SELECT format('%I.%I',n.nspname,c.relname) AS name FROM pg_class c
                 JOIN pg_namespace n ON n.oid=c.relnamespace
                 JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='record_id'
                 JOIN pg_attribute k ON k.attrelid=c.oid AND k.attname='archived_at'
                WHERE c.relkind='r'`,
            )
          ).rows;
          await holder.query('BEGIN');
          let change: Promise<string>;
          let charge: Promise<string>;
          try {
            let held = 0;
            for (const { name } of table)
              held +=
                (
                  await holder.query(
                    `SELECT 1 FROM ${name} WHERE record_id=$1 FOR UPDATE`,
                    [record],
                  )
                ).rowCount ?? 0;
            assert.ok(held > 0, 'the record has no row to wait for');
            change = move(visit, record, 'change_the_contract');
            await waiting(1);
            charge = generate(visit, record);
            await waiting(2);
          } finally {
            await holder.query('ROLLBACK');
            holder.release();
          }
          assert.equal(await change, 'succeeded');
          assert.match(await charge, /SEMANTIC_OPERATION_INPUT_INVALID/u);
          assert.deepEqual(await billed(record), []);
          await notBilledHere(visit, record, FROM_QUOTE);
          // BATCH-258 (BILL-AT-CAP-1): "Ready to bill" says why a quote is not
          // charged, in the stage's own words, and Cancel still names the amount.
          const list = new URL('/', f.app.baseUrl);
          list.searchParams.set('surface', id(`surface.${visit}_list`));
          list.searchParams.set(
            id(`parameter.${visit}_list_legal_entity_scope`),
            company,
          );
          list.searchParams.set('ready', '1');
          const ready = await fetch(list, {
            headers: { cookie: 'northstar-demo-actor=manager' },
          });
          const stopped =
            /<section class="panel" aria-label="Not charged now">[\s\S]*?<\/section>/u.exec(
              await ready.text(),
            )?.[0] ?? '';
          assert.ok(
            stopped.includes(record) &&
              /Charges are generated only while this record is “Contracted” or “Closed”; it is “Quote”\./u.test(
                stopped,
              ),
            'the list does not say why a quote is not charged: ' + stopped,
          );
          assert.match(
            await confirming(visit, record, 'cancel_quote'),
            /Not billed yet: CAD 45\.00 before tax\. Charges are generated only while this record is “Contracted” or “Closed”: after this it can never be billed\. You can still confirm\./u,
          );
          await contract(visit, record);
          assert.equal(await generate(visit, record), 'succeeded');
          assert.deepEqual(await billed(record), ['4500']);
          assert.equal(await generate(visit, record), 'succeeded');
          assert.deepEqual(await billed(record), ['4500']);
          // On a draft nobody issued, nothing is "not billed yet"; it is lost
          // all the same. Closing changes nothing, and says nothing.
          await onlyThatNothingMore(visit, record);
          assert.doesNotMatch(
            await confirming(visit, record, 'close'),
            /can be billed for this record/u,
          );
        },
      );

      await t.test(
        'back before the agreed end: cancelling says that nothing more can be billed',
        async () => {
          const own = [wall(-2, 9), wall(2, 9)] as const;
          const record = await make(trip, 'Early back', ...own);
          await contract(trip, record);
          const booking = await booked(trip, 'van', record, own, own);
          await outAndBack(trip, 'van', record, booking, own[0], wall(-1, 9));
          await onlyThatNothingMore(trip, record);
        },
      );

      await t.test(
        'said to a person who may not see the amount, and before a later stage',
        async () => {
          const said = (
            from: 'quote' | 'approved' | 'contracted' | 'cancelled',
            to: string,
            reason?: string,
          ) =>
            f.app.runtime.entry.run({}, (view) => {
              // As another design would: Cancelled leads on to a stage Filed.
              const operation = structuredClone(
                view.projections.operation,
              ) as unknown as {
                payload: { operations: Record<string, unknown>[] };
              };
              const cancel = operation.payload.operations.find(
                (o) =>
                  o.operationId ===
                  id(`operation.${visit}_action_cancel_contract`),
              )!;
              const effect = cancel.effect as Record<string, unknown>;
              const file = {
                ...structuredClone(cancel),
                operationId: id(`operation.${visit}_action_file`),
                label: 'File',
                effect: {
                  ...effect,
                  fromStateId: effect.toStateId,
                  toStateId: id(`state.${visit}_filed`),
                },
              };
              // In this form's own design Cancelled is the end.
              if (
                reason === undefined &&
                ['contracted', 'cancelled'].includes(from)
              )
                operation.payload.operations.push(file);
              return moveUnbilledWarning(
                {
                  ...view,
                  projections: { ...view.projections, operation },
                } as never,
                {
                  quoteFor: () => id(`query.${visit}_get`),
                  read: (_, { records: [row] }) =>
                    Promise.resolve(
                      reason === undefined
                        ? { status: 'withheld' }
                        : ({
                            status: 'read',
                            cells: {
                              [row!.recordId]: { status: 'refused', reason },
                            },
                          } as never),
                    ),
                },
                {
                  entityId: id('entity.' + visit),
                  operationId: id(`operation.${visit}_action_${to}`),
                  recordId: randomUUID(),
                  revision: 1,
                  company,
                },
              ).then((line) => `${from}: ${line ?? 'nothing'}`);
            });
          assert.equal(
            await said('contracted', 'cancel_contract'),
            `contracted: ${NOTHING_MORE} You can still confirm.`,
          );
          assert.equal(
            await said('contracted', 'close'),
            'contracted: nothing',
          );
          assert.equal(
            await said('contracted', 'change_the_contract'),
            'contracted: nothing',
          );
          assert.equal(await said('cancelled', 'file'), 'cancelled: nothing');
          // A quote or an approved record could still have come to be billed.
          for (const from of ['quote', 'approved'] as const) {
            assert.equal(
              await said(from, 'cancel_' + from),
              `${from}: Whether everything is billed is not shown to you. After this nothing more can be billed for this record. You can still confirm.`,
            );
            assert.equal(
              await said(from, 'cancel_' + from, 'Its hours differ.'),
              `${from}: What is not billed yet could not be worked out: Its hours differ. After this nothing more can be billed for this record. You can still confirm.`,
            );
          }
        },
      );

      await t.test('a cancelled record is never billed', async () => {
        const record = await make(visit, 'Gone', wall(-8, 9), wall(-5, 9));
        assert.equal(await move(visit, record, 'cancel_quote'), 'succeeded');
        await notBilledHere(
          visit,
          record,
          /it is “Cancelled”\. No action takes it to such a stage, so its charges can no longer be generated\.$/u,
        );
      });
    });
  },
);
