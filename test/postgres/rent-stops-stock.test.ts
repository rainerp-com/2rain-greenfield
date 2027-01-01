// postgres-suite: postgres-741 (estimate 260 s)
/**
 * RENT-STOPS-1 on PostgreSQL where the units are stock: a stop and a collection
 * move no piece, the return does; both moments are put right on such a role
 * too; the unit's page and the lists read the same moments; a driver's own
 * action records the collection; a loss cannot be dated before it.
 *
 * Rentals, fleet units and rides are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  draftSlotMoments,
  slotMomentsTargets,
} from '../../packages/customization/src/booking-slot-moments.js';
import {
  draftSlotStop,
  slotStopTargets,
} from '../../packages/customization/src/booking-slot-stop.js';
import {
  draftResourceRowsRevision,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  STEP_DUE,
  STEP_DUE_SOURCE,
} from '../../packages/canonical-model/src/step-deadline-source.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { op, pageOf } from '../helpers/booking-edges-world.js';
import { manager } from '../helpers/booking-slot-ui-world.js';
import {
  at,
  correctionsChange,
  correctWorld,
  RENTAL,
  SLOT,
} from '../helpers/hire-correct-world.js';
import { pressFollowed } from '../helpers/press-followed.js';
import { words } from '../helpers/rate-hires.js';
import { readSourceView } from '../helpers/source-lists.js';
import { fetchJob } from '../helpers/stop-jobs.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

const HOUR = 3_600_000;
const start = Math.floor(Date.now() / HOUR) * HOUR;
/** A moment some hours before this hour. */
const ago = (hours: number) => new Date(start - hours * HOUR).toISOString();
const STOP = 'operatorRequested';
const COLLECTED = 'collected';

test(
  'RENT-STOPS-1: a unit that is stock is stopped, collected and put right',
  { timeout: 900_000 },
  async (t) => {
    const w = await correctWorld('rent-stops-stock', (authored) => [
      correctionsChange(authored),
      draftSlotStop(slotStopTargets(authored), {
        action: 'allowChargeStop',
        slotId: SLOT,
      }),
      draftSlotMoments(slotMomentsTargets(authored), {
        action: 'allowCollection',
        slotId: SLOT,
        placeOut: 'On site',
      }),
      {
        kind: 'declareStepDeadline',
        entity: `${NS}:entity.${RENTAL}`,
        state: `${NS}:state.${RENTAL}_agreed`,
        days: '1',
      } as CustomizationPatch,
      {
        kind: 'saveListView',
        surface: STEP_DUE_SOURCE,
        listLabel: 'Late',
        label: 'Late',
        columns: [STEP_DUE.title, STEP_DUE.due, STEP_DUE.late, STEP_DUE.place],
        sort: [{ column: STEP_DUE.due, direction: 'ascending' }],
        filters: [],
        conditions: {
          kind: 'comparison',
          schemaVersion: 'v6',
          operator: 'lessThan',
          left: {
            kind: 'engine',
            schemaVersion: 'v6',
            valueId: STEP_DUE.due,
          },
          right: { kind: 'today', schemaVersion: 'v6', of: 'day', add: 0 },
        },
      } as CustomizationPatch,
      draftResourceRowsRevision(authored as never, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Units by day',
        entity: `${NS}:entity.${RENTAL}`,
        slotIds: [SLOT],
      }) as CustomizationPatch,
      ...fetchJob(
        RENTAL.replace(/^custom_/u, ''),
        SLOT,
        op(`${RENTAL}_unit_collected`),
      ),
    ]);
    const { world, admin } = w;
    try {
      /** An order whose unit went out `hours` ago and is in stock since long. */
      const outSince = async (code: string, hours: number) => {
        const make = await w.setting(code);
        const unit = await w.stocked(make, `Loader ${code}`, ago(160));
        const ends = at(6);
        const rental = await w.agreedRental(
          make,
          `Rental ${code}`,
          at(-1, '00:00'),
          ends,
        );
        const held = await w.press(rental, 'hold', {
          resourceId: unit,
          quantity: '1',
          interval: { kind: 'now', end: ends },
        });
        await w.press(rental, 'confirm', {
          bookingId: held.bookingId,
          bookingRevision: held.revision,
        });
        await w.moveUnit(rental, 'start');
        await w.correct(rental, { start: ago(hours) });
        const away = (...at: number[]) =>
          w.countedAt(make.item, make.out, at.map(ago));
        return { make, unit, rental, away };
      };
      type Out = Awaited<ReturnType<typeof outSince>>;
      const pressed = async (
        { rental }: Out,
        verb: string,
        args: Record<string, ImmutableJsonValue>,
      ) => {
        const b = await w.booking(rental);
        return pressFollowed(world.runtime, op(`${RENTAL}_unit_${verb}`), {
          recordId: rental,
          expectedRevision: await w.revision(rental),
          arguments: {
            bookingId: b.id,
            bookingRevision: b.revision,
            reason: 'Told by phone.',
            ...args,
          },
        });
      };
      const stop = (on: Out, hours: number) =>
        pressed(on, 'charge_stop', {
          pauseReason: STOP,
          effectiveAt: ago(hours),
        });
      const collect = (on: Out, hours: number) =>
        pressed(on, 'collected', {
          pauseReason: COLLECTED,
          effectiveAt: ago(hours),
        });
      const moments = async ({ rental }: Out) =>
        (
          await admin.query<{
            id: string;
            revision: number;
            reason: string;
            from: Date;
            until: Date | null;
          }>(
            `SELECT * FROM (SELECT DISTINCT ON (evidence_id) evidence_id::text AS id,revision,reason,
                effective_start AS "from",effective_end AS until,voided FROM platform.booking_use_revisions
               WHERE booking_id=$1 AND evidence_kind='pause' ORDER BY evidence_id,revision DESC) p
              WHERE NOT voided ORDER BY "from",reason`,
            [(await w.booking(rental)).id],
          )
        ).rows;
      const told = async (on: Out) =>
        (await moments(on)).map(
          ({ reason, from, until }) =>
            `${reason} ${from.toISOString()} ${until?.toISOString() ?? 'open'}`,
        );
      const putRight = async (
        on: Out,
        reason: string,
        what: Record<string, ImmutableJsonValue>,
      ) => {
        const last = (await moments(on)).find((one) => one.reason === reason)!;
        return pressed(on, 'correct_moment', {
          evidenceId: last.id,
          evidenceRevision: last.revision,
          ...what,
        });
      };
      const place = async (type: string, id: string, full = false) =>
        world.runtime.entry.run(manager, async (view) =>
          (
            await world.runtime.bookingPlaces(
              view,
              COMPANY,
              `${NS}:entity.${type}`,
              [id],
              full,
            )
          )?.get(id),
        );
      const jobs = async ({ rental }: Out) => {
        const { rows } = await admin.query<{ id: string }>(
          `SELECT target_record_id::text AS id FROM platform.docgen_raised_records WHERE source_record_id=$1`,
          [rental],
        );
        return rows.map(({ id }) => id);
      };
      const stage = async (job: string) =>
        Object.values((await world.read('custom_fetch', job)).values).find(
          (value) =>
            typeof value === 'string' && value.includes(':state.custom_fetch_'),
        );
      /** The driver's own button, reviewed and confirmed as its page does. */
      const drive = async (job: string) => {
        const operationId = op('custom_fetch_action_start');
        const review = await world.runtime.entry.run(manager, (view) =>
          world.runtime.operationGateway.prepareMoveReview(
            view,
            world.runtime.operationMediation.issueInvocation(view, 'UI'),
            operationId,
            job,
            COMPANY,
          ),
        );
        assert.ok(review.input, JSON.stringify(review).slice(0, 1500));
        const done = await world.runtime.entry.run(manager, (view) =>
          world.runtime.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input: review.input ?? null,
              idempotencyKey: randomUUID(),
              confirmationGrant: review.grant ?? null,
            },
            world.runtime.operationMediation.issueInvocation(view, 'UI'),
          ),
        );
        return { review, done };
      };

      await t.test(
        'the stop and the collection move no piece, the return does',
        async () => {
          const on = await outSince('S1', 48);
          assert.equal(await place(TYPES.unit, on.unit), 'On site');
          await stop(on, 20);
          assert.equal((await jobs(on)).length, 1);
          await collect(on, 10);
          assert.deepEqual(await told(on), [
            `${STOP} ${ago(20)} open`,
            `${COLLECTED} ${ago(10)} open`,
          ]);
          assert.equal((await w.booking(on.rental)).state, 'inUse');
          assert.deepEqual(await on.away(49, 48, 20, 10, 0), [0, 1, 1, 1, 1]);
          assert.equal(await place(TYPES.unit, on.unit), 'On its way back');
          assert.match(
            (await place(TYPES.unit, on.unit, true)) ?? '',
            /^On its way back since \d{4}-\d{2}-\d{2} \d{2}:\d{2}/u,
          );
          const shown = words(await pageOf(world, RENTAL, on.rental).actions());
          assert.match(shown, /is on its way back/u);
          await w.moveUnit(on.rental, 'return', ago(2));
          assert.deepEqual(await told(on), [
            `${STOP} ${ago(20)} ${ago(2)}`,
            `${COLLECTED} ${ago(10)} ${ago(2)}`,
          ]);
          assert.deepEqual(await on.away(48, 10, 3, 2, 0), [1, 1, 1, 0, 0]);
          assert.equal(await place(TYPES.unit, on.unit), 'Yard');
        },
      );
      await t.test(
        'both are put right and taken back, before and after the return; stock never follows',
        async () => {
          const on = await outSince('S2', 48);
          await stop(on, 20);
          await collect(on, 10);
          await putRight(on, COLLECTED, { start: ago(12) });
          await putRight(on, STOP, { start: ago(24) });
          assert.deepEqual(await told(on), [
            `${STOP} ${ago(24)} open`,
            `${COLLECTED} ${ago(12)} open`,
          ]);
          await assert.rejects(
            putRight(on, STOP, { start: ago(11) }),
            /booking\./u,
          );
          await w.moveUnit(on.rental, 'return', ago(2));
          await putRight(on, STOP, { void: true });
          await putRight(on, COLLECTED, { start: ago(6) });
          assert.deepEqual(await told(on), [
            `${COLLECTED} ${ago(6)} ${ago(2)}`,
          ]);
          assert.deepEqual(await on.away(48, 12, 6, 3, 2), [1, 1, 1, 1, 0]);
          // Home before it was collected cannot be; not at all, and it is out
          // again, on its way back since the same hour.
          await assert.rejects(
            w.correct(on.rental, { end: ago(8) }),
            /booking\./u,
          );
          await w.correct(on.rental, { takeBack: true });
          assert.deepEqual(await told(on), [`${COLLECTED} ${ago(6)} open`]);
          assert.equal(await place(TYPES.unit, on.unit), 'On its way back');
          // Heard of only after the return.
          await w.moveUnit(on.rental, 'return', ago(1));
          await pressed(on, 'correct_moment', {
            moment: 'stop',
            start: ago(30),
          });
          assert.deepEqual(await told(on), [
            `${STOP} ${ago(30)} ${ago(1)}`,
            `${COLLECTED} ${ago(6)} ${ago(1)}`,
          ]);
        },
      );
      await t.test(
        'the driver’s own action records the collection in the same press, once',
        async () => {
          const on = await outSince('S3', 48);
          await stop(on, 20);
          const [job] = await jobs(on);
          const { review, done } = await drive(job!);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(review));
          assert.equal((await moments(on)).at(-1)?.reason, COLLECTED);
          assert.match((await stage(job!)) as string, /under_way$/u);
          assert.equal(await place(TYPES.unit, on.unit), 'On its way back');
          assert.deepEqual(await on.away(0), [1]);
          // Already said at the office: the action goes on and adds nothing.
          const second = await outSince('S4', 48);
          await stop(second, 20);
          await collect(second, 3);
          const [other] = await jobs(second);
          assert.equal((await drive(other!)).done.outcome, 'succeeded');
          assert.deepEqual(await told(second), [
            `${STOP} ${ago(20)} open`,
            `${COLLECTED} ${ago(3)} open`,
          ]);
        },
      );
      await t.test(
        'the lists of units and of rentals say the place',
        async () => {
          const on = await outSince('S5', 48);
          const home = await w.stocked(await w.setting('S6'), 'Loader S6');
          assert.equal(await place(TYPES.unit, home), 'Yard');
          assert.equal(await place(RENTAL, on.rental), 'On site');
          await stop(on, 20);
          assert.match(
            (await place(RENTAL, on.rental)) ?? '',
            /^On site, charge stopped on /u,
          );
          await collect(on, 4);
          assert.match(
            (await place(RENTAL, on.rental)) ?? '',
            /^On its way back/u,
          );
          const has = await world.runtime.entry.run(manager, (view) =>
            world.runtime.whoHas(view, COMPANY, {
              entityId: `${NS}:entity.${TYPES.unit}`,
              recordId: on.unit,
            }),
          );
          assert.match(has?.place ?? '', /^On its way back since /u);
          assert.equal(has?.who.length, 1);
          // The late list: this order is agreed for 5 days, 4 too long. Days are
          // counted from now: a midnight of the company may lie behind `start`.
          const client = await admin.connect();
          try {
            await client.query("SET session_replication_role = 'replica'");
            await client.query(
              `UPDATE platform.trust_business_change_documents SET recorded_at=$2 WHERE record_id=$1`,
              [on.rental, new Date(Date.now() - 5 * 24 * HOUR)],
            );
          } finally {
            await client.query("SET session_replication_role = 'origin'");
            client.release();
          }
          const late = await world.runtime.entry.run(manager, (view) =>
            readSourceView(
              world.runtime.queryGateway,
              view,
              `${NS}:surface.custom_late_list`,
              'Late',
              COMPANY,
            ),
          );
          const row = late.rows.find(({ recordId }) => recordId === on.rental);
          assert.equal(row?.text[STEP_DUE.late], '4');
          assert.match(row?.text[STEP_DUE.place] ?? '', /^On its way back/u);
          // The calendar with a row for each unit.
          const calendar = await world.runtime.entry.run(manager, (view) => {
            const surface = readCompiledSurfaceManifest(view).surfaces.find(
              ({ calendarResourceRows }) => calendarResourceRows,
            )!;
            return renderSurfaceRuntimeWithData(
              view,
              `/?surface=${encodeURIComponent(surface.surfaceId)}&collectionCompany=${COMPANY}&${encodeURIComponent(`${NS}:parameter.${RENTAL}_list_legal_entity_scope`)}=${COMPANY}&date=${at(0).slice(0, 10)}`,
              {
                queryGateway: world.runtime.queryGateway,
                operationGateway: world.runtime.operationGateway,
                operationMediation: world.runtime.operationMediation,
              },
            );
          });
          assert.match(
            words(JSON.stringify(calendar)),
            /Loader S5.*?On its way back/u,
          );
        },
      );
    } finally {
      await w.close();
    }
  },
);
