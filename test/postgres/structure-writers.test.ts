// postgres-suite: postgres-76 (estimate 150 s)
/**
 * BOM-3a, design read amendment 9: the acyclic check sits on the single
 * line-write path, so a writer that is not a person typing a line is held to
 * it too. Here the writers are:
 *
 * - a line fill into the list type itself (X29, `lineFills`): filling list L
 *   from list M copies M's lines, Sub-list links included; when M names L,
 *   the fill would make L contain itself and is refused, all or nothing (no
 *   line of the fill is stored);
 * - "Makes item" set later on a list (LINK-SET-LATER on a header link; fix
 *   round, finding 3): every live line naming that item then names the list,
 *   so a set that closes a loop is refused by name.
 *
 * A parts list is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  CHILD,
  ITEM,
  LIST,
  MAKES,
  MAKES_ITEM,
  NAME,
  PARENT,
  QTY,
  fld,
  listChange,
  rel,
  structureMember,
} from '../helpers/structure-fixture.js';
import { withoutDocumentPosting } from '../helpers/without-document-posting.js';

const FILL = 'northstar.app:operation.custom_parts_list_fill';
const SET_MAKES = 'northstar.app:operation.custom_parts_list_set_makes_item';
const COPY_FROM = rel('parts_list_copy_from');
const NUMBER = fld('parts_list_lines_line_number');

function application() {
  const patches = [
    listChange(),
    {
      kind: 'addLink',
      entity: LIST,
      label: 'Copy from',
      target: LIST,
    },
    {
      kind: 'declareLifecycle',
      entity: LIST,
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Released' }],
      transitions: [{ label: 'Release', from: 'Draft', to: 'Released' }],
    },
    structureMember(),
  ];
  const result = applyCustomizationPatches(
    withoutDocumentPosting(
      JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    ),
    patches.map((p) => CustomizationPatchSchema.parse(p)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  // "Makes item" set later (LINK-SET-LATER): a set operation over the
  // record's own header link, a copy of the update's grant and read.
  type Op = Record<string, unknown> & { effect: Record<string, unknown> };
  const operations = result.authored.operations as Op[];
  const update = operations.find(
    (o) => o.operationId === 'northstar.app:operation.custom_parts_list_update',
  )!;
  assert.ok(update, 'the Parts list update operation');
  const setMakes: Op = { ...update };
  delete setMakes.precondition;
  Object.assign(setMakes, {
    operationId: SET_MAKES,
    label: 'Set makes item',
    confirmation: 'humanRequired',
    effect: {
      entity: update.effect.entity,
      kind: 'setRelationEffect',
      relationId: MAKES_ITEM,
      schemaVersion: update.effect.schemaVersion,
    },
  });
  const authored = {
    ...result.authored,
    operations: [...operations, setMakes],
    lineFills: [
      {
        id: FILL,
        targetEntity: LIST,
        targetLines: PARENT,
        sourceLink: COPY_FROM,
        sourceLines: PARENT,
        scale: { targetQuantityField: MAKES, sourceBatchField: MAKES },
        map: [
          { from: NUMBER, to: NUMBER, scaled: false },
          { from: QTY, to: QTY, scaled: true },
          { from: CHILD, to: CHILD, scaled: false },
        ],
        allowedStates: ['northstar.app:state.custom_parts_list_draft'],
      },
    ],
  };
  return rentalApplication(authored, customPermissionBindings(authored));
}

test(
  'BOM-3a: a line fill into the list type is held to the acyclic check',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'structure-writers',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(databaseUrl, 'structure-writers', {
          compiledApplication: application(),
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const MANAGER = {
            headers: { cookie: 'northstar-demo-actor=manager' },
          };
          const list = async (name: string, copyFrom?: string) => {
            const result = await world.invoke('custom_parts_list_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: { [NAME]: name, [MAKES]: '1' },
              relations: copyFrom ? { [COPY_FROM]: copyFrom } : {},
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!.recordId;
          };
          let number = 0;
          const line = async (listId: string, child?: string) => {
            const result = await world.invoke(
              'custom_parts_list_lines_create',
              {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: { [NUMBER]: String((number += 1)), [QTY]: '2' },
                relations: {
                  [PARENT]: listId,
                  ...(child ? { [CHILD]: child } : {}),
                },
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          const fill = async (target: string) => {
            const preview = await runtime.entry.run(MANAGER, (view) =>
              runtime.operationGateway.previewLineFill(view, FILL, target),
            );
            try {
              const result = await world.invoke(
                'custom_parts_list_fill',
                preview.input,
              );
              return result.outcome;
            } catch (error) {
              const e = error as { code?: string; message?: string };
              return `${String(e.code)}: ${String(e.message)}`;
            }
          };
          const seededItem = composedApplicationSeed('distributor').find(
            (r) => r.operationId === 'northstar.app:operation.item_create',
          )!;
          const item = async (sku: string) => {
            const result = await world.invoke('item_create', {
              recordId: randomUUID(),
              values: {
                ...(seededItem.values as Record<string, unknown>),
                'northstar.app:field.item_sku': sku,
                'northstar.app:field.item_name': sku,
              },
              relations: {},
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!.recordId;
          };
          const itemLine = async (listId: string, itemId: string) => {
            const result = await world.invoke(
              'custom_parts_list_lines_create',
              {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: { [NUMBER]: String((number += 1)), [QTY]: '1' },
                relations: { [PARENT]: listId, [ITEM]: itemId },
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          const revisionOf = async (listId: string) =>
            Number((await world.read('custom_parts_list', listId)).revision);
          // A set is opened from the record's company (LINK-SET-LATER).
          const setMakes = async (listId: string, itemId: string) => {
            const input = {
              recordId: listId,
              expectedRevision: await revisionOf(listId),
              target: itemId,
            };
            try {
              const result = await runtime.entry.run(MANAGER, (view) =>
                runtime.operationGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: SET_MAKES,
                    input,
                    idempotencyKey: randomUUID(),
                    confirmationGrant:
                      runtime.operationMediation.issueConfirmationGrant(
                        view,
                        SET_MAKES,
                        input,
                      ),
                  },
                  runtime.operationMediation.issueInvocation(
                    view,
                    'UI',
                    COMPANY,
                  ),
                ),
              );
              return result.outcome === 'succeeded'
                ? 'succeeded'
                : JSON.stringify(result);
            } catch (error) {
              const e = error as { code?: string; message?: string };
              return `${String(e.code)}: ${String(e.message)}`;
            }
          };
          const lines = async (listId: string) =>
            (
              await world.list(
                'northstar.app:query.custom_parts_list_lines_list',
                { parentScope: { recordId: listId, relationId: PARENT } },
              )
            ).length;

          await t.test(
            'a fill whose copied lines name nothing above the target is stored',
            async () => {
              const leaf = await list('Leaf');
              await line(leaf);
              const source = await list('Source');
              await line(source, leaf);
              await line(source);
              const target = await list('Target', source);
              assert.equal(await fill(target), 'succeeded');
              assert.equal(await lines(target), 2);
            },
          );

          await t.test(
            'a fill that would make the target contain itself is refused, and stores nothing',
            async () => {
              // The template is chosen when the target is made; then a line
              // of the template names the target.
              const template = await list('Template');
              const target = await list('Frame', template);
              await line(template);
              await line(template, target);
              assert.equal(
                await fill(target),
                'STRUCTURE_CYCLE: Frame cannot contain itself.',
                'a fill making the target contain itself was not refused',
              );
              assert.equal(await lines(target), 0, 'all or nothing');
            },
          );

          await t.test(
            'a fill that would close a longer loop is refused, naming the path',
            async () => {
              const template = await list('Kit template');
              const target = await list('Kit', template);
              const inner = await list('Inner');
              await line(inner, target);
              await line(template, inner);
              assert.equal(
                await fill(target),
                'STRUCTURE_CYCLE: Kit cannot contain Inner: Inner already contains Kit (Inner → Kit).',
                'a fill closing a longer loop was not refused',
              );
              assert.equal(await lines(target), 0, 'all or nothing');
            },
          );
          await t.test(
            'setting "Makes item" later on a list that names that item is refused: it cannot contain itself',
            async () => {
              const bolt = await item('BOM3A-SELF');
              const self = await list('Self kit');
              await itemLine(self, bolt);
              assert.equal(
                await setMakes(self, bolt),
                'STRUCTURE_CYCLE: Self kit cannot contain itself.',
                'makes-set-later self loop was not refused',
              );
            },
          );

          await t.test(
            'setting "Makes item" later that closes a loop through two items is refused, naming the path',
            async () => {
              // Upper makes item U; Lower holds item U (Lower → Upper).
              // Upper holds item L; setting Lower to make L closes Upper → Lower → Upper.
              const upperItem = await item('BOM3A-U');
              const lowerItem = await item('BOM3A-L');
              const upper = await list('Upper');
              const lower = await list('Lower');
              assert.equal(await setMakes(upper, upperItem), 'succeeded');
              await itemLine(lower, upperItem);
              await itemLine(upper, lowerItem);
              assert.equal(
                await setMakes(lower, lowerItem),
                'STRUCTURE_CYCLE: Upper cannot contain Lower: Lower already contains Upper (Lower → Upper).',
                'makes-set-later loop was not refused',
              );
              // An item no line names: nothing to loop.
              assert.equal(
                await setMakes(lower, await item('BOM3A-FREE')),
                'succeeded',
              );
            },
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
