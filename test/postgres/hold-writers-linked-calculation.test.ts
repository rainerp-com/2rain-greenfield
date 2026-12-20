// postgres-suite: postgres-132 (estimate 150 s)
/**
 * HOLD-WRITERS-1 review M1, at the provider level: a linked move re-derives
 * the lines of the record it moves exactly as the by-hand press does. A
 * linked move carries no values, so the only way its prepared patch carries
 * one is a calculation that reads the moved record's step, which Customize
 * refuses to save (test/postgres/hold-writers.test.ts, "M1 cannot happen
 * through Customize"). This release is built by hand: a contract's
 * calculation reads its step and sets the contract's Quantity, its lines
 * need Quantity per x the contract's Quantity (G16-LINKED-READS-S2), and a
 * Dispatch's Go moves the contract through a linked step.
 *
 * Claim with an expected-red control (test/evidence/HOLD-WRITERS-1.
 * expected-red.json, hold-writers-linked-move-rederives): the lines show
 * the quantity the calculation set, never the one before it.
 * Rental is a test case only: every block is general (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  h,
  l,
  rentalApplication,
  type Authored,
} from '../helpers/line-totals-fixture.js';
import {
  CONTRACT,
  MEMBERS,
  PARENT,
  QUANTITY,
  QUANTITY_PER,
  REQUIRED,
  linkedReadsAuthored,
} from '../helpers/linked-reads-s2-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const NS = 'northstar.app';
const DISPATCH = `${NS}:entity.custom_dispatch`;
const STEP = `${NS}:derived_state_field.machine.custom_rental_contract`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

const STEP_BLOCK = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'quantity-at-step',
  label: 'Quantity at a step',
  description:
    'Sets the quantity to one before the record has a step and to four once it has one.',
  inputs: [{ key: 'step', label: 'Step', type: 'text', optional: true }],
  outputs: [
    { key: 'quantity', label: 'Quantity (hundredths)', type: 'integer' },
  ],
  body: 'return { quantity: input.step ? 400 : 100 };',
  examples: [
    { label: 'A step', input: { step: 'x' }, output: { quantity: 400 } },
    { label: 'No step yet', input: { step: null }, output: { quantity: 100 } },
  ],
  uses: [
    {
      entityId: CONTRACT,
      inputs: [{ port: 'step', fieldId: STEP }],
      sets: [
        {
          port: 'quantity',
          fieldId: QUANTITY,
          when: 'always',
          decimals: 2,
          minimum: 0,
        },
      ],
      guards: [],
    },
  ],
});

function linkedCalculationAuthored(): Authored {
  const authored = linkedReadsAuthored([
    {
      kind: 'declareLifecycle',
      entity: CONTRACT,
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Released' }],
      transitions: [{ label: 'Release', from: 'Draft', to: 'Released' }],
    },
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Dispatch',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLink',
          entity: DISPATCH,
          label: 'Job',
          target: CONTRACT,
        },
        {
          kind: 'declareLifecycle',
          entity: DISPATCH,
          initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Started' }],
          transitions: [{ label: 'Go', from: 'Open', to: 'Started' }],
        },
      ],
    },
    {
      kind: 'addLinkedStep',
      entity: DISPATCH,
      action: 'Go',
      link: `${NS}:relation.custom_dispatch_job`,
      operation: `${NS}:operation.custom_rental_contract_action_release`,
    },
    ...MEMBERS,
  ]);
  // By hand: Customize refuses a calculation that reads the step.
  return {
    ...authored,
    logicBlocks: [{ ...STEP_BLOCK, compiled: compileLogicBlock(STEP_BLOCK) }],
  } as Authored;
}

test(
  'review M1: a linked move whose calculation sets a header value re-derives the lines as the by-hand press does',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'hold-writers-linked-calculation',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const authored = linkedCalculationAuthored();
        const runtime = await startRuntime(
          databaseUrl,
          'hold-writers-linked-calculation',
          {
            compiledApplication: rentalApplication(
              authored,
              customization.customPermissionBindings(authored),
            ),
          },
        );
        try {
          const world = worldOver(runtime, String(connection.database));
          const succeeded = (result: { outcome?: string }) =>
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          const contractId = randomUUID();
          const contract = await world.invoke('custom_rental_contract_create', {
            recordId: contractId,
            legalEntityId: COMPANY,
            values: {
              [h('name')]: 'Work order',
              [h('currency')]: 'USD',
              [QUANTITY]: '1',
            },
          });
          succeeded(contract);
          const lineId = randomUUID();
          succeeded(
            await world.invoke('custom_rental_contract_lines_create', {
              recordId: lineId,
              legalEntityId: COMPANY,
              values: {
                [l('line_number')]: '1',
                [l('item')]: 'Steel',
                [QUANTITY_PER]: '2',
              },
              relations: { [PARENT]: contractId },
            }),
          );
          const required = async () =>
            String(
              (await world.read('custom_rental_contract_lines', lineId)).values[
                REQUIRED
              ],
            ).replace(/\.0+$/u, '');
          assert.equal(await required(), '2');
          const dispatchId = randomUUID();
          succeeded(
            await world.invoke('custom_dispatch_create', {
              recordId: dispatchId,
              legalEntityId: COMPANY,
              values: { [`${NS}:field.custom_dispatch_name`]: 'D' },
              relations: { [`${NS}:relation.custom_dispatch_job`]: contractId },
            }),
          );
          const operationId = `${NS}:operation.custom_dispatch_action_go`;
          const result = await runtime.entry.run(MANAGER, async (view) => {
            const prepared = (await runtime.operationGateway.prepareMoveReview(
              view,
              runtime.operationMediation.issueInvocation(view, 'UI'),
              operationId,
              dispatchId,
              COMPANY,
            )) as { input?: unknown; grant?: string };
            return runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: (prepared.input ?? null) as never,
                idempotencyKey: randomUUID(),
                confirmationGrant: prepared.grant ?? null,
              },
              runtime.operationMediation.issueInvocation(view, 'UI'),
            );
          });
          succeeded(result as { outcome?: string });
          const moved = await world.read('custom_rental_contract', contractId);
          assert.equal(
            String(moved.values[QUANTITY]).replace(/\.0+$/u, ''),
            '4',
            'the calculation did not run on the linked move',
          );
          assert.equal(
            await required(),
            '8',
            'the linked move left the lines at the quantity before the calculation',
          );
        } finally {
          await runtime.close();
        }
      },
    );
  },
);
