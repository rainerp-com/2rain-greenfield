// postgres-suite: postgres-676 (estimate 190 s)
/**
 * SHOP-PLAN-2 on PostgreSQL: jobs that hold parts for their lines get the
 * plan's dates while the stock of the same parts moves. The stock of every job
 * of the press is locked before the first of them, as a receipt and a slip do.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CustomizationPatchSchema,
  bookableResourceTargets,
  bookingOwnerTargets,
  customizationTargets,
  draftBookableResource,
  draftBookingSlot,
  draftResourceBlock,
  draftWorkPlan,
  preparePatchForRecording,
  workPlanOffers,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  entity,
  field,
  JOB,
  ns,
  relation,
  withOrderingFor,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import { applied } from '../helpers/work-plan-shop.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const BENCH = 'custom_bench';
/** The jobs of the stock tests, planned on a bench. */
function plannedJobs(): { authored: Json; surfaceId: string } {
  const before = withOrderingFor();
  // One list of changes, as the booking parts ask for it.
  const chain: CustomizationPatch[] = [];
  let authored = before;
  const next = (change: unknown) => {
    chain.push(
      preparePatchForRecording(CustomizationPatchSchema.parse(change)),
    );
    authored = applied(before, chain);
  };
  next({
    kind: 'addRecordType',
    label: 'Bench',
    companyOwnership: 'tenantShared',
    fields: [
      { label: 'Name', type: 'text', required: true },
      {
        label: 'Status',
        type: 'choice',
        required: true,
        options: ['Ready', 'Down'],
      },
    ],
  });
  next({
    kind: 'addLink',
    label: 'Bench',
    entity: entity(JOB),
    target: entity(BENCH),
  });
  for (const one of [
    { label: 'Hours needed', type: 'decimal', scale: 2 },
    { label: 'Planned start', type: 'date' },
    { label: 'Planned end', type: 'date' },
  ])
    next({ kind: 'addField', entity: entity(JOB), field: one });
  next(
    draftBookableResource(bookableResourceTargets(authored as never), {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(BENCH) },
    }),
  );
  next(
    draftBookingSlot(
      bookableResourceTargets(authored as never),
      bookingOwnerTargets(authored as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: entity(JOB),
          resourceEntityId: entity(BENCH),
          role: 'bench',
          roleLabel: 'Bench',
        },
      },
      [],
    ),
  );
  const { bookingRules } = customizationTargets(authored as never);
  const block = bookingRules!.blocks.find(
    (b) => b.resourceEntity === entity(BENCH),
  )!;
  const status = block.fields.find((f) => f.label === 'Status')!;
  next(
    draftResourceBlock(bookingRules!, {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity(BENCH),
        fieldId: status.fieldId,
        values: [status.values.find((v) => v.label === 'Down')!.valueId],
        plan: {
          calendar: { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '23:00' },
        },
      },
    }),
  );
  const offer = workPlanOffers(authored).find(
    (o) => o.entityId === entity(JOB),
  )!;
  const stage = (label: string) =>
    offer.stages.find((one) => one.label === label)!.id;
  const revision = draftWorkPlan([offer], {
    kind: 'addWorkPlan',
    label: 'Bench plan',
    entity: entity(JOB),
    relationId: relation(`${JOB}_bench`),
    neededFieldId: field(`${JOB}_hours_needed`),
    startFieldId: field(`${JOB}_planned_start`),
    endFieldId: field(`${JOB}_planned_end`),
    // No job names a bench: the plan takes one that is ready.
    anyOf: `${ns}option.${BENCH}_status_ready`,
    whole: 'all',
    stages: {
      quoted: [stage('Draft')],
      agreed: [stage('Open')],
      done: [stage('Closed')],
    },
  });
  next(revision);
  return { authored, surfaceId: revision.surfaceId };
}

test(
  'two jobs that hold parts get their dates in one press while the parts move',
  { timeout: 900_000 },
  async () => {
    const { authored, surfaceId } = plannedJobs();
    await withEphemeralPostgres(
      'shop-several-stock',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'shop-several-stock',
          connection,
          pool,
        );
        try {
          const pump = await w.item('PUMP');
          await w.made(BENCH, {
            name: 'Bench',
            status: `${ns}option.${BENCH}_status_ready`,
          });
          const jobs = [
            await w.job('Job A', [[pump, '4']]),
            await w.job('Job B', [[pump, '3']]),
          ];
          const order = await w.order('Order AB', [
            { item: pump, quantity: '4', for: jobs[0]!.lines[0]! },
            { item: pump, quantity: '3', for: jobs[1]!.lines[0]! },
            { item: pump, quantity: '50' },
          ]);
          const receive = async (
            name: string,
            line: number,
            quantity: string,
          ) =>
            w.receive(
              await w.arrival(name, order.recordId, [
                {
                  item: pump,
                  quantity,
                  origin: order.lines[line]!,
                  cost: '12',
                },
              ]),
            );
          await receive('Truck A', 0, '4');
          await receive('Truck B', 1, '3');
          const held = async () => [
            await w.heldFor(jobs[0]!.lines[0]!),
            await w.heldFor(jobs[1]!.lines[0]!),
          ];
          assert.deepEqual(await held(), [4, 3]);
          // Back in draft a job can be edited, and keeps what it holds.
          const ids = jobs.map((job) => job.recordId);
          const write = async (recordId: string, patch: Json) => {
            const { revision } = await w.world.read(JOB, recordId);
            w.succeeded(
              await w.world.invoke(`${JOB}_update`, {
                recordId,
                expectedRevision: revision,
                patch: Object.fromEntries(
                  Object.entries(patch).map(([k, v]) => [
                    field(`${JOB}_${k}`),
                    v,
                  ]),
                ) as never,
              }),
            );
          };
          for (const one of ids) {
            await w.move(JOB, one, 'reopen');
            await write(one, { hours_needed: '2' });
          }
          assert.deepEqual(await held(), [4, 3]);
          const use = (yes: { digest: string; follows: string } | null) =>
            w.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                w.runtime.workPlanDates.use(
                  view,
                  {
                    surfaceId,
                    company: COMPANY,
                    recordIds: ids,
                    withoutQuoted: false,
                  },
                  yes,
                ),
            );
          for (let n = 0; n < 6; n += 1) {
            for (const one of ids)
              await write(one, { planned_start: null, planned_end: null });
            const shown = await use(null);
            assert.ok(shown.status === 'review', JSON.stringify(shown));
            assert.equal(shown.review.changes, 2);
            const truck = await w.arrival(
              `Truck ${String(n)}`,
              order.recordId,
              [
                {
                  item: pump,
                  quantity: '1',
                  origin: order.lines[2]!,
                  cost: '12',
                },
              ],
            );
            const [written] = await Promise.all([
              use({
                digest: shown.review.digest,
                follows: shown.review.follows.read,
              }),
              w.receive(truck),
            ]);
            assert.equal(written.status, 'written', JSON.stringify(written));
          }
          assert.deepEqual(await held(), [4, 3], 'a date moved a held part');
          for (const one of ids) {
            const { values } = await w.world.read(JOB, one);
            assert.ok(values[field(`${JOB}_planned_start`)]);
          }
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
