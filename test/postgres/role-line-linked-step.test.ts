// postgres-suite: postgres-792 (estimate 90 s)
/**
 * ROLE-LINE-1: a move of one record moves another, whose calculation changes a
 * figure that its lines follow; a calculation of the line sets its days from
 * it. Each line is judged again by the rule on its days, and the rule reads
 * the linked item by the tick of who pressed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import { sharedRecordPermissionId } from '../../packages/canonical-model/src/role-choices.js';
import { catalogDefinition } from '../../packages/customization/src/document-generation-draft.js';
import * as customization from '../../packages/customization/src/index.js';
import { customizationTargets } from '../../packages/customization/src/targets.js';
import {
  fieldComparisonValidationDraft,
  literalValidationDraft,
} from '../../packages/customization/src/validation-draft.js';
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
import { linkedCalculationAuthored } from '../helpers/linked-calculation-fixture.js';
import {
  LINES,
  PARENT,
  QUANTITY,
  QUANTITY_PER,
  REQUIRED,
} from '../helpers/linked-reads-s2-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const NS = 'northstar.app';
const ITEM = `${NS}:entity.item`;
const PRODUCT = `${NS}:relation.custom_rental_contract_lines_product`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const WORDS = 'The words of the line are not the name of its product.';
const linkProduct = {
  kind: 'addLink',
  entity: LINES,
  label: 'Product',
  target: ITEM,
  required: false,
};

const DAYS_BLOCK = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'line-days',
  label: 'Days of a line',
  description: 'Sets the days of a line to the quantity it requires.',
  inputs: [
    { key: 'required', label: 'Required (hundredths)', type: 'integer' },
  ],
  outputs: [{ key: 'days', label: 'Days (hundredths)', type: 'integer' }],
  body: 'return { days: input.required };',
  examples: [
    { label: 'Two', input: { required: 200 }, output: { days: 200 } },
    { label: 'Eight', input: { required: 800 }, output: { days: 800 } },
  ],
  uses: [
    {
      entityId: LINES,
      inputs: [{ port: 'required', fieldId: REQUIRED, decimals: 2 }],
      sets: [
        {
          port: 'days',
          fieldId: l('days'),
          when: 'always',
          decimals: 2,
          minimum: 0,
        },
      ],
      guards: [],
    },
  ],
});

/** The rule looks again whenever the days of the line change. */
function nameRule() {
  const target = customizationTargets(
    catalogDefinition(
      linkedCalculationAuthored([linkProduct]) as never,
    ) as never,
  ).validationTargets!.find((one) => one.entityId === LINES)!;
  const named = fieldComparisonValidationDraft(target, {
    fieldId: l('item'),
    operator: 'equal',
    relationId: PRODUCT,
    otherFieldId: `${NS}:field.item_name`,
    message: WORDS,
  });
  const needed = literalValidationDraft(target, {
    fieldId: l('days'),
    check: 'minimum',
    limit: '0',
    message: WORDS,
  });
  const { schemaVersion } = named.rule;
  return {
    ...named,
    rule: {
      ...named.rule,
      predicate: {
        kind: 'all' as const,
        schemaVersion,
        terms: [named.rule.predicate, needed.rule.predicate],
      },
    },
  };
}

test('the lines of a record that a linked step moves are judged by the reads of who pressed', () =>
  withEphemeralPostgres(
    'role-line-linked-step',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const designed = linkedCalculationAuthored([linkProduct, nameRule()]);
      const authored = {
        ...designed,
        logicBlocks: [
          ...(designed.logicBlocks as unknown[]),
          { ...DAYS_BLOCK, compiled: compileLogicBlock(DAYS_BLOCK) },
        ],
      } as Authored;
      const runtime = await startRuntime(databaseUrl, 'role-line-linked-step', {
        compiledApplication: rentalApplication(
          authored,
          customization.customPermissionBindings(authored),
        ),
      });
      try {
        const world = worldOver(runtime, String(connection.database));
        const made = async (
          local: string,
          values: Record<string, string>,
          relations: Record<string, string> = {},
          company = true,
        ) => {
          const recordId = randomUUID();
          const result = await world.invoke(`${local}_create`, {
            recordId,
            ...(company && { legalEntityId: COMPANY }),
            values,
            relations,
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return recordId;
        };
        const steel = await made(
          'item',
          {
            [`${NS}:field.item_sku`]: 'STEEL-1',
            [`${NS}:field.item_name`]: 'Steel',
            [`${NS}:field.item_base_unit`]: 'EA',
          },
          {},
          false,
        );
        /** A contract of one line, and the dispatch that will release it. */
        const scene = async () => {
          const contract = await made('custom_rental_contract', {
            [h('name')]: 'Work order',
            [h('currency')]: 'USD',
            [QUANTITY]: '1',
          });
          const line = await made(
            'custom_rental_contract_lines',
            {
              [l('line_number')]: '1',
              [l('item')]: 'Steel',
              [QUANTITY_PER]: '2',
            },
            { [PARENT]: contract, [PRODUCT]: steel },
          );
          const dispatch = await made(
            'custom_dispatch',
            { [`${NS}:field.custom_dispatch_name`]: 'D' },
            { [`${NS}:relation.custom_dispatch_job`]: contract },
          );
          return { line, dispatch };
        };
        const go = async (dispatch: string) => {
          const operationId = `${NS}:operation.custom_dispatch_action_go`;
          try {
            const { outcome } = await runtime.entry.run(
              MANAGER,
              async (view) => {
                const issued = () =>
                  runtime.operationMediation.issueInvocation(view, 'UI');
                const prepared =
                  (await runtime.operationGateway.prepareMoveReview(
                    view,
                    issued(),
                    operationId,
                    dispatch,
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
                  issued(),
                );
              },
            );
            return outcome;
          } catch (error) {
            return (error as Error).message;
          }
        };
        const needs = async (line: string) =>
          Number(
            (await world.read('custom_rental_contract_lines', line)).values[
              REQUIRED
            ],
          );
        const first = await scene();
        const second = await scene();
        const third = await scene();

        const { tenantId, environmentId } = runtime.identity;
        const principal = await runtime.entry.run(MANAGER, (view) =>
          Promise.resolve(view.principalId),
        );
        // This person's role no longer reads the list of items.
        await pool.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at = now()
             FROM platform.current_policy_memberships m
            WHERE (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
              AND (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
              AND g.permission_id = $4 AND g.revoked_at IS NULL`,
          [tenantId, environmentId, principal, `${NS}:permission.item_read`],
        );
        assert.match(
          await go(first.dispatch),
          /This needs “Item name” of the linked “Product”, which you may not see\./u,
        );
        assert.equal(await needs(first.line), 2, 'nothing was changed');

        await pool.query(
          `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
           SELECT DISTINCT tenant_id, environment_id, role_id, $4, $5 FROM platform.current_policy_memberships
            WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
          [
            tenantId,
            environmentId,
            principal,
            sharedRecordPermissionId(ITEM),
            ITEM,
          ],
        );
        assert.equal(await go(second.dispatch), 'succeeded');
        assert.equal(await needs(second.line), 8);

        // It is read, not waved through: the item has another name by now.
        assert.equal(
          (
            await world.invoke('item_update', {
              recordId: steel,
              expectedRevision: 1,
              patch: { [`${NS}:field.item_name`]: 'Iron' },
            })
          ).outcome,
          'succeeded',
        );
        assert.ok((await go(third.dispatch)).includes(WORDS));
        assert.equal(await needs(third.line), 2);
      } finally {
        await runtime.close();
      }
    },
  ));
