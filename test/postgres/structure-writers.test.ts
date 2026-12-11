// postgres-suite: postgres-57 (estimate 150 s)
/**
 * BOM-3a, design read amendment 9: the acyclic check sits on the single
 * line-write path, so a writer that is not a person typing a line is held to
 * it too. Here the writer is a line fill into the list type itself (X29,
 * `lineFills`): filling list L from list M copies M's lines, Sub-list links
 * included; when M names L, the fill would make L contain itself and is
 * refused, all or nothing (no line of the fill is stored).
 *
 * A parts list is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  CHILD,
  LIST,
  MAKES,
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
  const authored = {
    ...result.authored,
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
  return rentalApplication(authored, result.permissionBindings);
}

test(
  'BOM-3a: a line fill into the list type is held to the acyclic check',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'structure-writers',
      async ({ connection, pool }) => {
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
              );
              assert.equal(await lines(target), 0, 'all or nothing');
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
