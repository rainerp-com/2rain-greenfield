// postgres-suite: postgres-127 (estimate 341 s)
/**
 * SANDBOXED-LOGIC-2 on PostgreSQL, end to end: an owner-built record type is
 * added through Customize; the scripted assistant drafts a calculation used
 * on it (a calculated price) and the form drafts a second (a guard and a
 * default); a different person approves each (the examples run again and
 * the stored program must be what the code compiles to); then a real record
 * is created and updated through the product's operation path and its
 * stored charge is the block's value, re-validated as its money field. A
 * false guard and a hostile block (an endless loop on one input, an
 * out-of-bounds value on another) refuse the save and store nothing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import {
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { compiledApplication } from '../helpers/customization-fixture.js';
import { scriptedDrafter } from '../helpers/drafting-kind-choice.js';
import { RENTAL_CHARGE } from '../helpers/logic-block-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const ENTITY = `${NS}:entity.custom_rental`;
const f = (slug: string) => `${NS}:field.custom_rental_${slug}`;
const RENTAL_TYPE = {
  kind: 'addRecordType',
  label: 'Rental',
  fields: [
    { label: 'Customer', type: 'text', required: true },
    { label: 'First day', type: 'date' },
    { label: 'Days', type: 'number' },
    {
      label: 'Day rate',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
    {
      label: 'Weekend rate',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
    { label: 'Minimum days', type: 'number' },
    { label: 'Discount', type: 'number' },
    {
      label: 'Charge',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
    {
      label: 'Deposit',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
    { label: 'Reference', type: 'text' },
  ],
} as const;

const PRICED: LogicBlockDefinition = LogicBlockDefinitionSchema.parse({
  ...RENTAL_CHARGE,
  uses: [
    {
      entityId: ENTITY,
      inputs: [
        { port: 'start', fieldId: f('first_day') },
        { port: 'days', fieldId: f('days') },
        { port: 'dayRate', fieldId: f('day_rate'), decimals: 2 },
        { port: 'weekendRate', fieldId: f('weekend_rate'), decimals: 2 },
        { port: 'minimumDays', fieldId: f('minimum_days') },
        { port: 'discountPercent', fieldId: f('discount') },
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
      guards: [],
    },
  ],
});
const LIMITS = {
  logicBlockId: 'rental-limits',
  label: 'Rental limits',
  description: 'At most 60 days; the reference defaults to R- and the days.',
  inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
  outputs: [
    { key: 'allowed', label: 'Allowed', type: 'boolean' },
    { key: 'reference', label: 'Reference', type: 'text' },
  ],
  body: "return { allowed: input.days <= 60, reference: 'R-' + String(input.days) };",
  examples: [
    {
      label: 'Three days',
      input: { days: 3 },
      output: { allowed: true, reference: 'R-3' },
    },
  ],
  uses: [
    {
      entityId: ENTITY,
      inputs: [{ port: 'days', fieldId: f('days') }],
      sets: [{ port: 'reference', fieldId: f('reference'), when: 'whenEmpty' }],
      guards: [{ port: 'allowed', message: 'A rental is at most 60 days.' }],
    },
  ],
};
/** Passes its example, then misbehaves on inputs the example never tried. */
const HOSTILE = {
  logicBlockId: 'rental-deposit',
  label: 'Rental deposit',
  description: 'A deposit of ten dollars a day.',
  inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
  outputs: [{ key: 'deposit', label: 'Deposit (cents)', type: 'integer' }],
  body: 'if (input.days === 7) { while (true) {} }\nreturn { deposit: input.days === 5 ? 9007199254740991 : input.days * 1000 };',
  examples: [
    { label: 'One day', input: { days: 1 }, output: { deposit: 1000 } },
  ],
  uses: [
    {
      entityId: ENTITY,
      inputs: [{ port: 'days', fieldId: f('days') }],
      sets: [
        {
          port: 'deposit',
          fieldId: f('deposit'),
          when: 'always',
          decimals: 2,
          maximum: 10_000_000,
        },
      ],
      guards: [],
    },
  ],
};

test(
  'an assistant-drafted, independently approved calculation prices a real record, a guard refuses, and a hostile block is contained',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'logic-block-record',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'logic-block-record',
          compiledApplication,
        };
        const runtime = await openComposedApplicationRuntime(options);
        const opened = await openCustomizeService({
          ...options,
          draftingProvider: () =>
            Promise.resolve(
              scriptedDrafter([
                () => ({
                  toolCalls: [
                    {
                      name: customization.DRAFT_CUSTOMIZATION_TOOL,
                      input: { kind: 'saveLogicBlock', block: PRICED },
                    },
                  ],
                }),
              ]),
            ),
        });
        const service = opened.service;
        const live = async (patchId: string) => {
          await service.approve(patchId);
          const activation = await service.activate(patchId);
          assert.equal(
            activation.status,
            'activated',
            JSON.stringify(activation),
          );
        };
        const save = async (change: unknown) => {
          const draft = await service.draft(change, 'visualBuilder');
          assert.equal(draft.status, 'drafted', JSON.stringify(draft));
          await live((draft as { patchId: string }).patchId);
        };
        const invoke = (operation: string, input: unknown) =>
          runtime.entry.run({ headers: { authorization: 'local' } }, (view) =>
            runtime.operationGateway.invoke(
              view,
              {
                confirmationGrant: null,
                idempotencyKey: randomUUID(),
                input,
                operationId: `${NS}:operation.custom_rental_${operation}`,
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              },
              runtime.operationMediation.issueInvocation(view, 'UI'),
            ),
          );
        const create = (values: Record<string, unknown>) =>
          invoke('create', {
            recordId: randomUUID(),
            values: {
              [f('customer')]: 'Avery',
              [f('first_day')]: '2027-01-01',
              [f('days')]: '3',
              [f('day_rate')]: '100',
              [f('weekend_rate')]: '150',
              [f('minimum_days')]: '1',
              [f('discount')]: '0',
              ...values,
            },
          });
        const stored = (result: unknown) =>
          (result as { readBack?: { values?: Record<string, unknown> } })
            .readBack?.values ?? {};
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

          // The assistant drafts the calculation and where it is used; the
          // reviewer reads the use, and approval re-runs the examples.
          const drafted = await service.draftFromRequest(
            'Price each rental from our weekend rates, minimum days and customer discount.',
          );
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          const { patchId, renderedDiff } = drafted as {
            patchId: string;
            renderedDiff: string;
          };
          assert.match(
            renderedDiff,
            /sets Charge \(northstar\.app:field\.custom_rental_charge\) from charge on every save/u,
          );
          await live(patchId);
          // The form drafts the guard and the default.
          const form = customization.logicBlockFromForm({
            id: LIMITS.logicBlockId,
            label: LIMITS.label,
            description: LIMITS.description,
            inputs: 'days | integer | Days',
            outputs:
              'allowed | boolean | Allowed\nreference | text | Reference',
            body: LIMITS.body,
            examples: `Three days | {"days":3} | {"allowed":true,"reference":"R-3"}`,
            uses: JSON.stringify(LIMITS.uses),
          });
          assert.notEqual(typeof form, 'string', String(form));
          await save(form);

          // A real record: the stored charge is the block's value as its
          // money field stores it; what was typed into it does not count.
          const first = await create({ [f('charge')]: '1' });
          assert.equal((first as { outcome: string }).outcome, 'succeeded');
          assert.equal(stored(first)[f('charge')], '400.00');
          assert.equal(stored(first)[f('reference')], 'R-3');
          // An update recomputes it.
          const recordId = (first as { readBack: { recordId: string } })
            .readBack.recordId;
          const updated = await invoke('update', {
            recordId,
            expectedRevision: 1,
            patch: { [f('discount')]: '15' },
          });
          assert.equal(stored(updated)[f('charge')], '340.00');
          assert.equal(stored(updated)[f('reference')], 'R-3');

          // A false guard refuses the save; nothing is stored.
          const before = await count();
          await assert.rejects(() => create({ [f('days')]: '61' }), {
            code: 'MODULE_LOGIC_GUARD_REFUSED',
            message: 'A rental is at most 60 days.',
          });
          assert.equal(await count(), before);

          // A hostile block passes its example and is approved; on the inputs
          // it misbehaves on, the save is refused and nothing is stored.
          await save({ kind: 'saveLogicBlock', block: HOSTILE });
          assert.equal(
            stored(await create({ [f('days')]: '2' }))[f('deposit')],
            '20.00',
          );
          const settled = await count();
          await assert.rejects(() => create({ [f('days')]: '7' }), {
            code: 'MODULE_LOGIC_BLOCK_REFUSED',
          });
          await assert.rejects(() => create({ [f('days')]: '5' }), {
            code: 'MODULE_LOGIC_VALUE_INVALID',
          });
          assert.equal(await count(), settled);
        } finally {
          await opened.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
