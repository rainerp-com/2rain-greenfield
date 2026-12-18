// postgres-suite: postgres-113 (estimate 300 s)
/**
 * SANDBOXED-LOGIC-2 second review, N1 on PostgreSQL (orchestrator ruling):
 * an owner-built Rental has Days, Day rate and Charge, where Charge is the
 * platform's formula Days x Day rate. An approved block sets Day rate on
 * every save (100.00, or 80.00 from 7 days) and refuses more than 60 days.
 * After the block runs, the platform re-derives Charge from the block's rate,
 * on create, on an edit and on a move with arguments, so the stored Charge is
 * never the one computed from the rate before the block. A calculation that
 * reads a value calculated from a calculation's own result is refused when
 * drafted, and again at approval for a draft recorded without that check. A
 * move without arguments runs no calculation (none can read the state), and
 * a record stored before the block keeps its values until it is next written.
 * Each assertion names the check whose removal reds it
 * (test/evidence/SANDBOXED-LOGIC-2.expected-red.json).
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { auditFieldId } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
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
const STATE = `${NS}:derived_state_field.machine.custom_rental`;
const cad = { kind: 'fixed', code: 'CAD' } as const;
const RENTAL_TYPE = {
  kind: 'addRecordType',
  label: 'Rental',
  fields: [
    { label: 'Customer', type: 'text', required: true },
    { label: 'Days', type: 'number' },
    { label: 'Day rate', type: 'money', currency: cad },
    { label: 'Charge', type: 'money', currency: cad },
    { label: 'Notes', type: 'text' },
  ],
} as const;
const LIFECYCLE = {
  kind: 'declareLifecycle',
  entity: ENTITY,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Extended' }, { label: 'Closed' }],
  transitions: [
    { label: 'Extend', from: 'Open', to: 'Extended' },
    { label: 'Close', from: 'Open', to: 'Closed' },
  ],
} as const;
const CHARGE_FORMULA = {
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: ENTITY,
  value: {
    kind: 'derived',
    fieldId: f('charge'),
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: f('days') },
      right: { kind: 'field', fieldId: f('day_rate') },
    },
  },
} as const;
/** The review's tiered rate: 100.00 a day, 80.00 from seven days. */
const tiered = (daysFrom: { fieldId: string; decimals?: number }) => ({
  kind: 'saveLogicBlock',
  block: {
    logicBlockId: 'tiered-day-rate',
    label: 'Tiered day rate',
    description:
      'The day rate is 80.00 from seven days, otherwise 100.00; a rental is at most 60 days.',
    inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
    outputs: [
      { key: 'rate', label: 'Day rate (cents)', type: 'integer' },
      { key: 'allowed', label: 'Allowed', type: 'boolean' },
    ],
    body: 'return { rate: input.days >= 7 ? 8000 : 10000, allowed: input.days <= 60 };',
    examples: [
      {
        label: 'Three days',
        input: { days: 3 },
        output: { rate: 10000, allowed: true },
      },
      {
        label: 'Ten days',
        input: { days: 10 },
        output: { rate: 8000, allowed: true },
      },
      {
        label: 'Ninety days',
        input: { days: 90 },
        output: { rate: 8000, allowed: false },
      },
    ],
    uses: [
      {
        entityId: ENTITY,
        inputs: [{ port: 'days', ...daysFrom }],
        sets: [
          {
            port: 'rate',
            fieldId: f('day_rate'),
            when: 'always',
            decimals: 2,
          },
        ],
        guards: [{ port: 'allowed', message: 'A rental is at most 60 days.' }],
      },
    ],
  },
});
const N1 =
  'a formula reading a field a calculation sets was not re-derived after it';

test(
  'the platform re-derives its formulas after a calculation sets a field they read (create, edit, move with arguments), and refuses a calculation that reads its own result',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'logic-block-formula',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'logic-block-formula',
          compiledApplication,
        };
        const runtime = await openComposedApplicationRuntime(options);
        const opened = await openCustomizeService(options);
        const service = opened.service;
        const draft = async (change: unknown) =>
          (await service.draft(
            change as Parameters<typeof service.draft>[0],
            'visualBuilder',
          )) as {
            status: string;
            patchId?: string;
            code?: string;
            message?: string;
          };
        const save = async (change: unknown) => {
          const drafted = await draft(change);
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          await service.approve(drafted.patchId!);
          const activation = await service.activate(drafted.patchId!);
          assert.equal(
            activation.status,
            'activated',
            JSON.stringify(activation),
          );
        };
        const refusal = async (change: unknown) => {
          const drafted = await draft(change);
          return drafted.status === 'refused'
            ? `${String(drafted.code)}: ${String(drafted.message)}`
            : JSON.stringify(drafted);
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
        type Record_ = {
          recordId: string;
          revision: number;
          values: Record<string, unknown>;
        };
        const succeeded = (receipt: unknown): Record_ => {
          const { outcome, readBack } = receipt as {
            outcome: string;
            readBack?: Record_;
          };
          assert.equal(outcome, 'succeeded', JSON.stringify(receipt));
          assert.ok(readBack);
          return readBack;
        };
        const create = async (days: string, dayRate: string) =>
          succeeded(
            await invoke('create', {
              recordId: randomUUID(),
              values: {
                [f('customer')]: 'Avery',
                [f('days')]: days,
                [f('day_rate')]: dayRate,
              },
            }),
          );
        const lastChanges = async (recordId: string) =>
          JSON.stringify(
            (
              await pool.query<{ changes: unknown }>(
                `SELECT changes FROM platform.trust_business_change_documents
                  WHERE record_id = $1 ORDER BY revision DESC LIMIT 1`,
                [recordId],
              )
            ).rows[0]?.changes ?? null,
          );
        try {
          await save(RENTAL_TYPE);
          await save(LIFECYCLE);
          // Extend carries Days (declared by an approval, then taken off).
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
          await save(CHARGE_FORMULA);
          // L2: stored before any calculation is approved; it keeps its
          // values until it is next written.
          const before = await create('90', '100');
          assert.equal(before.values[f('charge')], '9000.00');

          // A calculation reading Charge (calculated from the Day rate it
          // sets) is refused while drafted, by label.
          assert.match(
            await refusal(tiered({ fieldId: f('charge'), decimals: 2 })),
            /^CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED: .*“Tiered day rate” reads “Charge”, which the platform calculates from “Day rate”, a field “Tiered day rate” sets/u,
            'a calculation reading a value calculated from its own result was drafted',
          );
          // The state is not a field a calculation can read, so a move
          // without arguments never needs one.
          assert.match(
            await refusal(tiered({ fieldId: STATE })),
            /^CUSTOMIZE_TARGET_NOT_FOUND: /u,
          );

          // A draft recorded without the drafting check (an earlier build):
          // approval re-checks the candidate it would make live.
          const recorded = await draft(tiered({ fieldId: f('days') }));
          assert.equal(recorded.status, 'drafted', JSON.stringify(recorded));
          const row = (
            await pool.query<{ payload: Buffer }>(
              'SELECT payload FROM platform.customization_patches WHERE patch_id = $1',
              [recorded.patchId],
            )
          ).rows[0];
          assert.ok(row);
          const payload = JSON.parse(row.payload.toString('utf8')) as {
            block: { uses: { inputs: Record<string, unknown>[] }[] };
          };
          payload.block.uses[0]!.inputs = [
            { port: 'days', fieldId: f('charge'), decimals: 2 },
          ];
          const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
          const rules = (
            await pool.query<{ rulename: string }>(
              "SELECT rulename FROM pg_rules WHERE schemaname = 'platform' AND tablename = 'customization_patches'",
            )
          ).rows.map(({ rulename }) => rulename);
          for (const rule of rules)
            await pool.query(
              `ALTER TABLE platform.customization_patches DISABLE RULE "${rule}"`,
            );
          await pool.query(
            'UPDATE platform.customization_patches SET payload = $2, payload_digest = $3 WHERE patch_id = $1',
            [
              recorded.patchId,
              bytes,
              createHash('sha256').update(bytes).digest('hex'),
            ],
          );
          for (const rule of rules)
            await pool.query(
              `ALTER TABLE platform.customization_patches ENABLE RULE "${rule}"`,
            );
          await assert.rejects(
            () => service.approve(recorded.patchId!),
            (error: { code?: string; message?: string }) =>
              error.code === 'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED' &&
              /reads “Charge”, which the platform calculates from “Day rate”/u.test(
                String(error.message),
              ),
            'approval did not re-check a calculation use it would make live',
          );

          await save(tiered({ fieldId: f('days') }));

          // Create: Charge is Days x the block's rate, not the typed one.
          const created = await create('3', '50');
          assert.equal(created.values[f('day_rate')], '100.00');
          assert.equal(created.values[f('charge')], '300.00', N1);

          // Edit Days 3 -> 10 with Notes (a two-field edit that omits Day
          // rate): the block sets 80.00 and Charge is re-derived from it.
          const edited = succeeded(
            await invoke('update', {
              recordId: created.recordId,
              expectedRevision: created.revision,
              patch: { [f('days')]: '10', [f('notes')]: 'long' },
            }),
          );
          assert.equal(edited.values[f('day_rate')], '80.00');
          assert.equal(edited.values[f('charge')], '800.00', N1);
          const editChanges = await lastChanges(created.recordId);
          assert.ok(editChanges.includes(auditFieldId(f('day_rate'))));
          assert.ok(editChanges.includes(auditFieldId(f('charge'))));

          // An unrelated edit keeps the right Charge and leaves it out.
          const noted = succeeded(
            await invoke('update', {
              recordId: created.recordId,
              expectedRevision: edited.revision,
              patch: { [f('notes')]: 'still long' },
            }),
          );
          assert.equal(noted.values[f('charge')], '800.00');
          assert.ok(
            !(await lastChanges(created.recordId)).includes(
              auditFieldId(f('charge')),
            ),
          );

          // A move with arguments: Extend 10 -> 5 days puts the rate back to
          // 100.00 and re-derives Charge; the audit classifies the rate the
          // block set although Extend's own field list omits it.
          const long = await create('10', '100');
          assert.equal(long.values[f('charge')], '800.00', N1);
          const extended = succeeded(
            await invoke('action_extend', {
              recordId: long.recordId,
              expectedRevision: long.revision,
              arguments: { [f('days')]: '5' },
            }),
          );
          assert.equal(extended.values[f('day_rate')], '100.00');
          assert.equal(extended.values[f('charge')], '500.00', N1);
          assert.ok(
            (await lastChanges(long.recordId)).includes(
              auditFieldId(f('day_rate')),
            ),
          );

          // A move without arguments runs no calculation: the record stored
          // before the block (90 days) closes, and keeps its values.
          const closed = succeeded(
            await invoke('action_close', {
              recordId: before.recordId,
              expectedRevision: before.revision,
            }),
          );
          assert.equal(
            closed.values[STATE],
            `${NS}:state.custom_rental_closed`,
          );
          assert.equal(closed.values[f('day_rate')], '100.00');
          assert.equal(closed.values[f('charge')], '9000.00');
        } finally {
          await opened.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
