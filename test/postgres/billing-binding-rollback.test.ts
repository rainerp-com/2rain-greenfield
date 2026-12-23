// postgres-suite: postgres-223 (estimate 520 s)
/**
 * BILLING-MANY-1 fix round 2 (B1), on PostgreSQL, through the Customize
 * service a person uses: one release adds a rate plan, the next binds it, a
 * service order's agreed week is billed at 210.00, and the owner presses
 * "Roll back the latest change". The plan stays declared but bills nothing.
 * Another time plan, bound instead, must never bill the same week again:
 * coverage is kept per plan, so only this refusal stops it.
 *
 * BATCH-251L (review B1), the second test: the plan ID itself is used again,
 * WITH the invoice, for a fee that is not due yet. Its old days must not be
 * hidden by a review that finds nothing due.
 *
 * RATE-START-1 (review B3), the third test: a rule rolled back and made again
 * under its own name, its time priced as one stretch instead of month by
 * month or the other way round, never prices billed time anew.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { civil, outcome } from '../helpers/billing-drafts-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
  type EphemeralPostgres,
} from '../helpers/postgres.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app:';
const field = (local: string) => `${NS}field.custom_${local}`;
const INVOICE = `${NS}entity.custom_invoice`;
const LINES = `${NS}entity.custom_invoice_lines`;
const ORDER = `${NS}entity.custom_service_order`;
const example = JSON.parse(
  readFileSync('apps/api/scripts/examples/service-billing.json', 'utf8'),
) as { kind: 'changeSet'; patches: Json[] };
const bindFirst = example.patches.at(-1)!;
const addFirst = example.patches.at(-2)!;
/** The first binding's terms without its invoice: quotes only. */
const bindOnly = Object.fromEntries(
  Object.entries(bindFirst).filter(([key]) => key !== 'drafts'),
);
const FIRST = 'service-day';
const SECOND = 'service-day-2';
const THIRD = 'service-day-3';
/**
 * A plan without time, bound for quotes only under the name "cleaning". Every
 * change below that binds a time plan carries one, so each has the same
 * stored fields: a new one is refused after a rollback (filed in BATCH-251).
 */
const cleaning = (
  id: string,
  version: string,
  bind: Json = bindOnly,
): Json[] => [
  {
    ...addFirst,
    ratePlan: {
      ...(addFirst.ratePlan as Json),
      id,
      version,
      slots: [{ kind: 'money', id: 'cleaning', currency: 'CAD', scale: 2 }],
      components: [
        {
          id: 'cleaning',
          kind: 'fixed',
          base: 'enrollment',
          stage: 'afterCapBeforeTax',
          taxClassification: 'standard',
          amount: 'cleaning',
          occurrence: { kind: 'oneOff', at: 'serviceStart' },
        },
      ],
    },
  },
  { ...bind, binding: 'cleaning', plan: { id, version } },
];
const WEEK = 'service-week';
const OTHER_WEEK = 'service-week-2';
/** A time plan billed every seven days, drafting onto the invoice. */
const weekly = (
  id: string,
  version: string,
  schedule: Json = { kind: 'fixedDays', days: 7 },
): Json[] => [
  {
    ...addFirst,
    ratePlan: {
      ...(addFirst.ratePlan as Json),
      id,
      version,
      schedule,
    },
  },
  { ...bindFirst, plan: { id, version } },
];
/** The owner's other terms: a second time plan, bound like the first. */
const second = [
  { ...addFirst, ratePlan: { ...(addFirst.ratePlan as Json), id: SECOND } },
  { ...bindFirst, plan: { id: SECOND, version: '1' } },
  ...cleaning('service-cleaning', '1'),
];
/** A third time plan, drafting onto the invoice as the first two did. */
const third = [
  { ...addFirst, ratePlan: { ...(addFirst.ratePlan as Json), id: THIRD } },
  { ...bindFirst, plan: { id: THIRD, version: '1' } },
];
const changeSet = (patches: readonly Json[]) => ({
  kind: 'changeSet',
  patches,
});

/** The application, the Customize service and what the cases below press. */
async function openRollbackWorld({ connection, pool }: EphemeralPostgres) {
  const options = {
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: 'billing-binding-rollback',
  };
  const app = await startComposedApplication({ ...options, port: 0 });
  const opened = await openCustomizeService(options);
  const close = async () => {
    await opened.close();
    await app.close();
  };
  try {
    const ship = async (change: unknown) => {
      const drafted = await opened.service.draft(change, 'visualBuilder');
      assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
      await opened.service.approve(drafted.patchId);
      const activated = await opened.service.activate(drafted.patchId);
      assert.equal(activated.status, 'activated');
    };
    // Release 1 lists the plan; release 2 binds it.
    await ship(changeSet(example.patches.slice(0, -1)));
    await ship(changeSet([bindFirst, ...cleaning('service-cleaning', '1')]));

    const world = worldOver(app.runtime, String(connection.database));
    const succeeded = (result: {
      outcome: string;
      readBack?: { recordId: string; revision: number } | null;
    }) => {
      assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      return result.readBack!;
    };
    const storage = (
      await pool.query<{
        plan: {
          entities: {
            entityId: string;
            physicalTableName: string;
            columns: { canonicalFieldId: string; physicalName: string }[];
          }[];
          relations: {
            relationId: string;
            relationColumn: { physicalName: string };
          }[];
        };
      }>(
        `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                  AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
        [app.runtime.identity.tenantId],
      )
    ).rows[0]!.plan;
    const entity = (entityId: string) =>
      storage.entities.find((e) => e.entityId === entityId)!;
    const table = (entityId: string) =>
      `north_star_module.${escapeIdentifier(entity(entityId).physicalTableName)}`;
    const relation = (relationId: string) =>
      escapeIdentifier(
        storage.relations.find((r) => r.relationId === relationId)!
          .relationColumn.physicalName,
      );
    const amount = escapeIdentifier(
      entity(LINES).columns.find(
        (c) => c.canonicalFieldId === field('invoice_lines_amount'),
      )!.physicalName,
    );
    const revisionOf = async (entityId: string, recordId: string) =>
      Number(
        (
          await pool.query<{ revision: string }>(
            `SELECT revision::text FROM ${table(entityId)} WHERE (tenant_id, record_id) = ($1,$2)`,
            [app.runtime.identity.tenantId, recordId],
          )
        ).rows[0]!.revision,
      );
    /** Every live invoice line addressed to a client. */
    const linesOf = async (client: string) =>
      (
        await pool.query<{
          recordId: string;
          revision: number;
          invoice: string;
          amount: string;
        }>(
          `SELECT l.record_id::text AS "recordId", l.revision::int AS revision,
                        n.record_id::text AS invoice, l.${amount}::text AS amount
                   FROM ${table(LINES)} l JOIN ${table(INVOICE)} n
                     ON (n.tenant_id, n.environment_id, n.record_id)
                      = (l.tenant_id, l.environment_id, l.${relation(`${NS}relation.custom_invoice_lines_parent`)})
                  WHERE l.tenant_id = $1 AND l.archived_at IS NULL
                    AND n.${relation(`${NS}relation.custom_invoice_client`)} = $2
                  ORDER BY l.record_id`,
          [app.runtime.identity.tenantId, client],
        )
      ).rows;
    /** A client's service order over an agreed week, 210.00 at 30 a day. */
    const order = async (name: string, more: Json = {}) => {
      const client = succeeded(
        await world.invoke('custom_client_create', {
          recordId: randomUUID(),
          relations: {},
          values: { [field('client_name')]: name },
        }),
      ).recordId;
      const { recordId } = succeeded(
        await world.invoke('custom_service_order_create', {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [field('service_order_name')]: 'Call-out',
            [field('service_order_currency')]: 'CAD',
            [field('service_order_starts_at')]: civil(-10, true),
            [field('service_order_ends_at')]: civil(-3, true),
            ...more,
          } as never,
          relations: {
            [`${NS}relation.custom_service_order_client`]: client,
          },
        }),
      );
      return { client, recordId };
    };
    const generate = async (recordId: string) =>
      outcome(
        world.invoke('custom_service_order_billing_generate', {
          recordId,
          expectedRevision: await revisionOf(ORDER, recordId),
        }),
      );
    /** Publish CAD 30 a day for the plan the live release binds. */
    const publish = async (
      patches: readonly Json[],
      planId: string,
      binding = '',
      values: Json = { daily: '30' },
      version = 'a',
    ) => {
      const applied = customization.applyCustomizationPatches(
        JSON.parse(
          readFileSync('apps/web/release/app.authored.json', 'utf8'),
        ) as Json,
        [
          customization.preparePatchForRecording(
            customization.CustomizationPatchSchema.parse(changeSet(patches)),
          ),
        ],
      );
      assert.ok(applied.status === 'applied', JSON.stringify(applied));
      const plan = BillingPlanSchema.parse(
        (applied.authored.billingPlans as { id: string }[]).find(
          (p) => p.id === planId,
        ),
      );
      const publisher = await order('Price holder', {
        [field(`service_order${binding}_billing_proposal`)]: JSON.stringify({
          schemaVersion: 'northstar.billing-rate-table/v1',
          version,
          currency: 'CAD',
          selector: { kind: 'base' },
          planDigest: compileRatePlan(plan).digest,
          effectiveFrom: `${version === 'a' ? '2020' : '2021'}-01-01T00:00:00.000Z`,
          values,
        }),
      });
      succeeded(
        await world.invoke(`custom_service_order${binding}_billing_publish`, {
          recordId: publisher.recordId,
          expectedRevision: await revisionOf(ORDER, publisher.recordId),
        }),
      );
    };
    /** The agreed start of a service order, an hour later. */
    const startLater = async (recordId: string) => {
      const start = civil(-10, true) as { readonly civil: string };
      succeeded(
        await world.invoke('custom_service_order_update', {
          recordId,
          expectedRevision: await revisionOf(ORDER, recordId),
          patch: {
            [field('service_order_starts_at')]: {
              ...start,
              civil: new Date(Date.parse(`${start.civil}:00.000Z`) + 3_600_000)
                .toISOString()
                .slice(0, 16),
            },
          } as never,
        }),
      );
    };
    /** Issue the client's one invoice, dated yesterday. */
    const issue = async (client: string, total = '210.00') => {
      const lines = await linesOf(client);
      const invoice = lines[0]!.invoice;
      succeeded(
        await world.invoke('custom_invoice_update', {
          recordId: invoice,
          expectedRevision: await revisionOf(INVOICE, invoice),
          patch: {
            [field('invoice_document_date')]: new Date(Date.now() - 86_400_000)
              .toISOString()
              .slice(0, 10),
          },
        }),
      );
      assert.equal(
        await outcome(
          world.invoke('custom_invoice_action_issue', {
            recordId: invoice,
            expectedRevision: await revisionOf(INVOICE, invoice),
            arguments: {
              total,
              lineSetDigest: openItemLineSetDigest(
                lines.map(({ recordId, revision }) => ({
                  recordId,
                  revision,
                })),
              ),
            },
          }),
        ),
        'succeeded',
      );
      return invoice;
    };
    /** Void it, press Generate twice: what the client is billed anew. */
    const voidAndBillAgain = async (
      { client, recordId }: { client: string; recordId: string },
      invoice: string,
    ) => {
      assert.equal(
        await outcome(
          world.invoke('custom_invoice_action_void', {
            recordId: invoice,
            expectedRevision: await revisionOf(INVOICE, invoice),
            arguments: {},
          }),
        ),
        'succeeded',
      );
      assert.equal(await generate(recordId), 'succeeded');
      assert.equal(await generate(recordId), 'succeeded');
      return (await linesOf(client))
        .filter((l) => l.invoice !== invoice)
        .map((l) => l.amount);
    };
    return {
      opened,
      close,
      ship,
      order,
      linesOf,
      generate,
      publish,
      startLater,
      issue,
      voidAndBillAgain,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

test(
  'BILLING-MANY-1 B1: a binding rolled back, another time plan bound: the days already billed are never drafted again',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billing-binding-rollback',
      async (postgres) => {
        const {
          opened,
          close,
          ship,
          order,
          linesOf,
          generate,
          publish,
          issue,
          voidAndBillAgain,
        } = await openRollbackWorld(postgres);
        try {
          await publish(example.patches, FIRST);

          // Billed and issued under the first plan, and one only drafted.
          const issued = await order('Harbour Clinic');
          assert.equal(await generate(issued.recordId), 'succeeded');
          const billed = await linesOf(issued.client);
          assert.deepEqual(
            billed.map((l) => l.amount),
            ['210.00'],
          );
          const invoice = await issue(issued.client);
          const drafted = await order('Quay Clinic');
          assert.equal(await generate(drafted.recordId), 'succeeded');
          // Never billed before the rollback.
          const fresh = await order('Mole Clinic');

          await t.test(
            'the product rolls the binding back: the first plan stays listed and bills nothing',
            async () => {
              const status = await opened.service.status();
              assert.equal(status.rollbackAvailable, true);
              assert.equal(
                (await opened.service.rollback()).status,
                'rolledBack',
              );
              const listed = (await opened.service.targets()).ratePlanBindings!;
              assert.deepEqual(
                listed.plans.map((p) => p.id),
                [FIRST],
                'the plan must still be declared, unbound',
              );
            },
          );

          // The owner binds other terms instead; no other bound plan drafts.
          await ship(changeSet(second));
          await publish([...example.patches.slice(0, -1), ...second], SECOND);

          await t.test(
            'an issued week under the plan rolled back: Generate refuses in words, names that plan and drafts nothing',
            async () => {
              const pressed = await generate(issued.recordId);
              assert.deepEqual(
                (await linesOf(issued.client)).map((l) => l.amount),
                ['210.00'],
                'the same seven days must never be drafted again under another plan (a second invoice of 210.00)',
              );
              assert.match(
                pressed,
                /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under rate plan “service-day”/u,
              );
            },
          );

          await t.test(
            'a week only drafted under the plan rolled back refuses too',
            async () => {
              const pressed = await generate(drafted.recordId);
              assert.deepEqual(
                (await linesOf(drafted.client)).map((l) => l.amount),
                ['210.00'],
                'a week already on a draft must never be drafted again under another plan',
              );
              assert.match(pressed, /rate plan “service-day”/u);
            },
          );

          await t.test(
            'a record the old plan never billed bills under the new one',
            async () => {
              assert.equal(await generate(fresh.recordId), 'succeeded');
              assert.deepEqual(
                (await linesOf(fresh.client)).map((l) => l.amount),
                ['210.00'],
              );
            },
          );

          await t.test(
            'the way out the refusal names, for the issued week and the drafted one: voided, each bills once under the new plan',
            async () => {
              assert.deepEqual(await voidAndBillAgain(issued, invoice), [
                '210.00',
              ]);
              assert.deepEqual(
                await voidAndBillAgain(drafted, await issue(drafted.client)),
                ['210.00'],
              );
            },
          );

          // BATCH-251 (review r3, N4): the ID of a plan that billed days and
          // was rolled back is used again for work without time, bound for
          // quotes only. It is bound, yet no Generate compares its old days.
          const reused = await order('Pier Clinic');
          assert.equal(await generate(reused.recordId), 'succeeded');
          await issue(reused.client);
          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          await ship(changeSet([...third, ...cleaning(SECOND, '2')]));
          await publish([...example.patches.slice(0, -1), ...third], THIRD);

          await t.test(
            'a plan ID billed for time, rolled back and bound again without time and without an invoice: another time plan never drafts those days again',
            async () => {
              const pressed = await generate(reused.recordId);
              assert.deepEqual(
                (await linesOf(reused.client)).map((l) => l.amount),
                ['210.00'],
                'days billed under a plan ID now bound without time must never be drafted again under another plan',
              );
              assert.match(
                pressed,
                /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under rate plan “service-day-2”/u,
              );
              // The third plan does bill: a record nobody billed.
              const unbilled = await order('Lock Clinic');
              assert.equal(await generate(unbilled.recordId), 'succeeded');
              assert.deepEqual(
                (await linesOf(unbilled.client)).map((l) => l.amount),
                ['210.00'],
              );
            },
          );
        } finally {
          await close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'BATCH-251L B1: a plan ID billed for time is used again for another charge: the days already billed are never drafted again',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billing-plan-id-reused',
      async (postgres) => {
        const {
          opened,
          close,
          ship,
          order,
          linesOf,
          generate,
          publish,
          issue,
          voidAndBillAgain,
        } = await openRollbackWorld(postgres);
        try {
          // BATCH-251L (review B1): the re-used plan ID DOES draft, for a
          // one-off fee that is not due while the order runs. Its review ends
          // at "not due" before it compares the old days with anything.
          const running = { [field('service_order_ends_at')]: null };
          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          const week = [
            ...weekly(WEEK, '1'),
            ...cleaning('service-cleaning', '1'),
          ];
          await ship(changeSet(week));
          await publish([...example.patches.slice(0, -1), ...week], WEEK);
          const open = await order('Tide Clinic', running);
          const kept = await order('Reef Clinic', running);
          for (const { client, recordId } of [open, kept]) {
            assert.equal(await generate(recordId), 'succeeded');
            assert.deepEqual(
              (await linesOf(client)).map((l) => l.amount),
              ['210.00'],
              'one finished week of a running order',
            );
          }
          const openInvoice = await issue(open.client);
          await issue(kept.client);
          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          const fee = [
            ...weekly(OTHER_WEEK, '1'),
            ...cleaning(WEEK, '2', bindFirst),
          ];
          await ship(changeSet(fee));
          const withFee = [...example.patches.slice(0, -1), ...fee];
          await publish(withFee, OTHER_WEEK);
          await publish(withFee, WEEK, '_cleaning', { cleaning: '25' });

          await t.test(
            'a plan ID billed for time, rolled back and bound again WITH the invoice for a fee not due yet: another time plan never drafts those days again',
            async () => {
              const pressed = await generate(open.recordId);
              assert.deepEqual(
                (await linesOf(open.client)).map((l) => l.amount),
                ['210.00'],
                'days billed under a component the plan no longer has must never be drafted again under another plan',
              );
              assert.match(
                pressed,
                /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under an earlier version of rate plan “service-week”/u,
              );
              // The way out the refusal names, and a record nobody billed.
              assert.deepEqual(await voidAndBillAgain(open, openInvoice), [
                '210.00',
              ]);
              const unbilled = await order('Weir Clinic', running);
              assert.equal(await generate(unbilled.recordId), 'succeeded');
              assert.deepEqual(
                (await linesOf(unbilled.client)).map((l) => l.amount),
                ['210.00'],
              );
            },
          );

          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          const newer = [
            ...weekly(WEEK, '3', { kind: 'onServiceEnd' }),
            ...cleaning('service-cleaning', '1'),
          ];
          await ship(changeSet(newer));
          await publish([...example.patches.slice(0, -1), ...newer], WEEK);

          await t.test(
            'an ordinary newer version of a plan that keeps its components accounts for the days its earlier version billed',
            async () => {
              assert.equal(await generate(kept.recordId), 'succeeded');
              assert.deepEqual(
                (await linesOf(kept.client)).map((l) => l.amount),
                ['210.00'],
                'the newer version bills no day twice and refuses nothing',
              );
              const unbilled = await order('Ford Clinic');
              assert.equal(await generate(unbilled.recordId), 'succeeded');
              assert.deepEqual(
                (await linesOf(unbilled.client)).map((l) => l.amount),
                ['210.00'],
              );
            },
          );
        } finally {
          await close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

/** A rule with a day and a week price: one stretch, or month by month. */
const dayAndWeek = (version: string, stretch: boolean): Json[] => {
  const [add, bind] = weekly(WEEK, version, { kind: 'onServiceEnd' });
  const plan = add!.ratePlan as Json & { components: Json[] };
  return [
    {
      ...add,
      ratePlan: {
        ...plan,
        ...(stretch && { pricingWindow: 'serviceTerm' }),
        slots: ['daily', 'weekly'].map((id) => ({
          kind: 'money',
          id,
          currency: 'CAD',
          scale: 2,
        })),
        components: [
          { ...plan.components[0], rates: { day: 'daily', week: 'weekly' } },
        ],
      },
    },
    bind!,
    ...cleaning('service-cleaning', '1'),
  ];
};

test(
  'RATE-START-1 B3: a rule rolled back and made again under its own name, its time priced another way: billed time is never priced anew',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billing-rule-remade',
      async (postgres) => {
        const world = await openRollbackWorld(postgres);
        const { opened, order, linesOf, generate, issue } = world;
        /** The rule goes live again in the other form, at these prices. */
        const remake = async (
          version: string,
          stretch: boolean,
          values: Json,
          table?: string,
        ) => {
          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          const rule = dayAndWeek(version, stretch);
          await world.ship(changeSet(rule));
          await world.publish(
            [...example.patches.slice(0, -1), ...rule],
            WEEK,
            '',
            values,
            table,
          );
        };
        const billed = async (name: string, total: string) => {
          const on = await order(name);
          assert.equal(await generate(on.recordId), 'succeeded');
          const amounts = (await linesOf(on.client)).map((l) => l.amount);
          assert.deepEqual(amounts, [total]);
          return on;
        };
        try {
          // The week costs 210.00, then 420.00, then 630.00.
          await remake('1', false, { daily: '40', weekly: '210' });
          for (const [step, form, was, now] of [
            [1, 'one stretch', '210.00', '420.00'],
            [2, 'month by month', '420.00', '630.00'],
          ] as const) {
            const same = await billed(`Same start ${String(step)}`, was);
            const later = await billed(`Later start ${String(step)}`, was);
            const drafted = await billed(`Draft only ${String(step)}`, was);
            const invoices = [
              await issue(same.client, was),
              await issue(later.client, was),
            ];
            await (step === 1
              ? remake('2', true, { daily: '80', weekly: '420' })
              : remake('3', false, { daily: '120', weekly: '630' }, 'b'));
            await world.startLater(later.recordId);

            for (const [k, on] of [same, later].entries())
              await t.test(
                `made again as ${form}, ${k ? 'the start an hour later' : 'the same start'}: refused in words, nothing drafted`,
                async () => {
                  const pressed = await generate(on.recordId);
                  assert.deepEqual(
                    (await linesOf(on.client)).map((l) => l.amount),
                    [was],
                    'time billed under an earlier form of the rule was priced anew',
                  );
                  assert.match(
                    pressed,
                    /billing\.coverageUnknown: Nothing was drafted\. .*billed under an earlier form of this rule .*Void that invoice, then generate the charges again, or bill the rest by hand\./u,
                  );
                },
              );
            await t.test(
              `made again as ${form}: a draft never issued is made again at the new prices`,
              async () => {
                assert.equal(await generate(drafted.recordId), 'succeeded');
                assert.equal(await generate(drafted.recordId), 'succeeded');
                assert.deepEqual(
                  (await linesOf(drafted.client)).map((l) => l.amount),
                  [now],
                );
              },
            );
            await t.test(
              `made again as ${form}: voided, the time bills once at the new prices`,
              async () => {
                for (const [k, on] of [same, later].entries())
                  assert.deepEqual(
                    await world.voidAndBillAgain(on, invoices[k]!),
                    [now],
                  );
              },
            );
          }
        } finally {
          await world.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
