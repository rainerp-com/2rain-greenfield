// postgres-suite: postgres-165 (estimate 403 s)
/**
 * SANDBOXED-LOGIC-2 on PostgreSQL, a move with arguments: an owner-built
 * Rental type is added through Customize with a lifecycle whose Extend move
 * carries the argument Days (declared by an approval, which is then taken
 * off; the move keeps its argument). An approved block computes the charge
 * from the days and the day rate on every save and guards "A rental is at
 * most 60 days." Extending a rental through the product's operation path
 * stores the new days and recomputes the charge; extending another to 90
 * days is refused by the guard and stores nothing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { compiledApplication } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const ENTITY = `${NS}:entity.custom_rental`;
const f = (slug: string) => `${NS}:field.custom_rental_${slug}`;
const money = { kind: 'fixed', code: 'CAD' } as const;
const RENTAL_TYPE = {
  kind: 'addRecordType',
  label: 'Rental',
  fields: [
    { label: 'Customer', type: 'text', required: true },
    { label: 'Days', type: 'number' },
    { label: 'Day rate', type: 'money', currency: money },
    { label: 'Charge', type: 'money', currency: money },
  ],
} as const;
const LIFECYCLE = {
  kind: 'declareLifecycle',
  entity: ENTITY,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Extended' }],
  transitions: [{ label: 'Extend', from: 'Open', to: 'Extended' }],
} as const;
/** The charge is the days at the day rate; a rental is at most 60 days. */
const EXTENDED_CHARGE = {
  logicBlockId: 'rental-extended-charge',
  label: 'Rental charge and limit',
  description:
    'Charges every day at the day rate; a rental is at most 60 days.',
  inputs: [
    { key: 'days', label: 'Days', type: 'integer' },
    { key: 'dayRate', label: 'Day rate (cents)', type: 'integer' },
  ],
  outputs: [
    { key: 'charge', label: 'Charge (cents)', type: 'integer' },
    { key: 'allowed', label: 'Allowed', type: 'boolean' },
  ],
  body: 'return { charge: input.days * input.dayRate, allowed: input.days <= 60 };',
  examples: [
    {
      label: 'Three days at 100.00',
      input: { days: 3, dayRate: 10000 },
      output: { charge: 30000, allowed: true },
    },
    {
      label: 'Ninety days is too long',
      input: { days: 90, dayRate: 100 },
      output: { charge: 9000, allowed: false },
    },
  ],
  uses: [
    {
      entityId: ENTITY,
      inputs: [
        { port: 'days', fieldId: f('days') },
        { port: 'dayRate', fieldId: f('day_rate'), decimals: 2 },
      ],
      sets: [
        {
          port: 'charge',
          fieldId: f('charge'),
          when: 'always',
          decimals: 2,
          minimum: 0,
        },
      ],
      guards: [{ port: 'allowed', message: 'A rental is at most 60 days.' }],
    },
  ],
};

test(
  'a move with arguments recomputes a calculated field and meets its guard (Extend sets Days to 90, 60-day guard)',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'logic-block-move',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'logic-block-move',
          compiledApplication,
        };
        const runtime = await openComposedApplicationRuntime(options);
        const opened = await openCustomizeService(options);
        const service = opened.service;
        const save = async (change: unknown) => {
          const draft = await service.draft(
            change as Parameters<typeof service.draft>[0],
            'visualBuilder',
          );
          assert.equal(draft.status, 'drafted', JSON.stringify(draft));
          const { patchId } = draft as { patchId: string };
          await service.approve(patchId);
          const activation = await service.activate(patchId);
          assert.equal(
            activation.status,
            'activated',
            JSON.stringify(activation),
          );
        };
        const invoke = (operation: string, input: Record<string, unknown>) =>
          runtime.entry.run({ headers: { authorization: 'local' } }, (view) => {
            const operationId = `${NS}:operation.custom_rental_${operation}`;
            const definition = parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).find((candidate) => candidate.operationId === operationId);
            assert.ok(definition, `no operation ${operationId}`);
            return runtime.operationGateway.invoke(
              view,
              {
                confirmationGrant:
                  definition.confirmation === 'humanRequired'
                    ? runtime.operationMediation.issueConfirmationGrant(
                        view,
                        operationId,
                        input as never,
                      )
                    : null,
                idempotencyKey: randomUUID(),
                input,
                operationId,
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              },
              runtime.operationMediation.issueInvocation(view, 'UI'),
            );
          });
        type Receipt = {
          outcome: string;
          readBack?: {
            recordId: string;
            revision: number;
            values: Record<string, unknown>;
          };
        };
        const create = async () => {
          const created = (await invoke('create', {
            recordId: randomUUID(),
            values: {
              [f('customer')]: 'Avery',
              [f('days')]: '3',
              [f('day_rate')]: '100',
            },
          })) as Receipt;
          assert.equal(created.outcome, 'succeeded');
          assert.ok(created.readBack);
          return created.readBack;
        };
        const extend = (
          record: { recordId: string; revision: number },
          days: string,
        ) =>
          invoke('action_extend', {
            recordId: record.recordId,
            expectedRevision: record.revision,
            arguments: { [f('days')]: days },
          }) as Promise<Receipt>;
        const table = `north_star_module."${physicalNameFor('table', ENTITY)}"`;
        const rowOf = async (recordId: string) =>
          (
            await pool.query<{ row: Record<string, unknown> }>(
              `SELECT to_jsonb(r) AS row FROM ${table} r WHERE record_id = $1`,
              [recordId],
            )
          ).rows[0]?.row;
        const count = async () =>
          Number(
            (
              await pool.query<{ n: string }>(
                'SELECT count(*) AS n FROM platform.trust_business_change_documents',
              )
            ).rows[0]?.n,
          );
        try {
          await save(RENTAL_TYPE);
          await save(LIFECYCLE);
          // The approval declares the argument; taking the approval off
          // keeps it, so Extend is an ordinary move that carries Days.
          await save({
            kind: 'requireApproval',
            entity: ENTITY,
            action: 'Extend',
            argumentFields: [f('days')],
          });
          await save({
            kind: 'requireApproval',
            entity: ENTITY,
            action: 'Extend',
            required: false,
          });
          await save({ kind: 'saveLogicBlock', block: EXTENDED_CHARGE });

          // The block prices the record on create.
          const first = await create();
          assert.equal(first.values[f('charge')], '300.00');

          // Extend with Days = 10 stores the days and recomputes the charge.
          const extended = await extend(first, '10');
          assert.equal(extended.outcome, 'succeeded');
          assert.equal(Number(extended.readBack?.values[f('days')]), 10);
          assert.equal(
            extended.readBack?.values[f('charge')],
            '1000.00',
            'the move did not recompute the calculated field',
          );
          assert.equal(
            extended.readBack?.values[
              `${NS}:derived_state_field.machine.custom_rental`
            ],
            `${NS}:state.custom_rental_extended`,
          );

          // Extend with Days = 90 meets the guard; nothing is stored.
          const second = await create();
          const rowBefore = await rowOf(second.recordId);
          assert.ok(rowBefore);
          const before = await count();
          await assert.rejects(
            () => extend(second, '90'),
            {
              code: 'MODULE_LOGIC_GUARD_REFUSED',
              message: 'A rental is at most 60 days.',
            },
            'a move with arguments skipped the guard',
          );
          assert.deepEqual(
            await rowOf(second.recordId),
            rowBefore,
            'a move with arguments skipped the guard',
          );
          assert.equal(
            await count(),
            before,
            'a move with arguments skipped the guard',
          );
        } finally {
          await opened.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
