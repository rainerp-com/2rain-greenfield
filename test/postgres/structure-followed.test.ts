// postgres-suite: postgres-664 (estimate 130 s)
/**
 * REAL-FAULTS-1: a list never contains itself (BOM-3a), also where a line goes
 * to another list and takes what it names with it. Nothing else changes what a
 * line names behind that check: Customize lets none of the links it goes by
 * start by itself from another record.
 *
 * A parts list is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  CHILD,
  ent,
  ITEM,
  LINES,
  LIST,
  MAKES_ITEM,
  NS,
  op,
  PARENT,
  rel,
} from '../helpers/structure-fixture.js';
import {
  MANAGER,
  prepareStructureWorld,
  refusalOf,
} from '../helpers/structure-world.js';

const CHOICE = ent('choice');
const ITS_LIST = rel('choice_its_list');
const ITS_ITEM = rel('choice_its_item');
const LINE_CHOICE = rel('parts_list_lines_choice');
const USUAL = rel('parts_list_usual_part');
const MOVE = op('parts_list_move_parts_list_lines_generate');

test(
  'a list never contains itself, also when a line is moved into it',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'structure-followed',
      async ({ connection, pool }) => {
        const w = await prepareStructureWorld(
          connection,
          pool,
          'structure-followed',
        );
        try {
          await w.ship({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Choice',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
              },
              {
                kind: 'addLink',
                entity: CHOICE,
                label: 'Its list',
                target: LIST,
              },
              {
                kind: 'addLink',
                entity: CHOICE,
                label: 'Its item',
                target: `${NS}:entity.item`,
              },
              {
                kind: 'addLink',
                entity: LINES,
                label: 'Choice',
                target: CHOICE,
              },
              {
                kind: 'addLink',
                entity: LIST,
                label: 'Usual part',
                target: LIST,
              },
            ],
          });
          for (const [fieldId, from] of [
            [CHILD, `${LINE_CHOICE} ${ITS_LIST}`],
            [ITEM, `${LINE_CHOICE} ${ITS_ITEM}`],
            [MAKES_ITEM, `${USUAL} ${MAKES_ITEM}`],
          ] as const) {
            const drafted = await w.opened.service.draft(
              {
                kind: 'declareStartingValue',
                entity: fieldId === MAKES_ITEM ? LIST : LINES,
                fieldId,
                from,
              },
              'visualBuilder',
            );
            assert.ok(drafted.status !== 'drafted', `${fieldId} may start`);
            assert.match(
              JSON.stringify(drafted),
              /cannot be filled in by itself from a linked record/u,
            );
          }
          await w.ship({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Move chosen lines',
            source: LIST,
            target: { kind: 'moveLines', lines: PARENT },
          });
          const parent = async (line: string) =>
            (
              await pool.query<{ parent: string }>(
                `SELECT ${w.relation(PARENT)}::text AS parent FROM ${w.table(LINES)} WHERE record_id=$1`,
                [line],
              )
            ).rows[0]?.parent;
          await t.test('by a line that goes to another list', async () => {
            const [door, lock, key] = [
              await w.list('Door'),
              await w.list('Lock'),
              await w.list('Key'),
            ];
            // Lock holds Door, and Key holds a line that names Lock.
            await w.line(lock, '1', { child: door });
            const moved = await w.line(key, '1', { child: lock });
            const move = async (into: string, line = moved) => {
              const gateway = w.app.runtime.operationGateway;
              const mediation = w.app.runtime.operationMediation;
              const from = await parent(line);
              const revision = await w.revision(LIST, from!);
              return w.app.runtime.entry.run(MANAGER, async (view) => {
                const shown = await gateway.previewTaskStep(view, MOVE, {
                  recordId: from!,
                  expectedRevision: revision,
                  company: COMPANY,
                  answers: { lines: line, into },
                });
                if (shown?.kind !== 'preview')
                  throw new Error(shown?.message ?? 'nothing shown');
                const input = {
                  recordId: from!,
                  expectedRevision: revision,
                  arguments: { lines: line, into },
                  read: String(shown.carries?.read),
                } as unknown as Readonly<Record<string, ImmutableJsonValue>>;
                return gateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: MOVE,
                    input,
                    idempotencyKey: randomUUID(),
                    confirmationGrant: mediation.issueOrdinaryGrant(
                      view,
                      MOVE,
                      input,
                    ),
                  },
                  mediation.issueInvocation(view, 'UI', COMPANY),
                );
              });
            };
            const said = await refusalOf(move(door));
            assert.match(
              said,
              /Door cannot contain Lock: Lock already contains Door/u,
              `the line stands on ${String(await parent(moved))}, Door is ${door}`,
            );
            assert.equal(await parent(moved), key);
            // The same by the item a list makes.
            const [doorItem, lockItem] = [
              await w.item('RF1-DOOR', 'Door'),
              await w.item('RF1-LOCK', 'Lock'),
            ];
            const [made, makes, third] = [
              await w.list('Door build', undefined, { item: doorItem }),
              await w.list('Lock build', undefined, { item: lockItem }),
              await w.list('Key build'),
            ];
            await w.line(makes, '1', { item: doorItem });
            const byItem = await w.line(third, '1', { item: lockItem });
            assert.match(
              await refusalOf(move(made, byItem)),
              /Door build cannot contain Lock build: Lock build already contains Door build/u,
              'by its item',
            );
            const free = await w.list('Shed');
            w.succeeded((await move(free)) as never);
            assert.equal(await parent(moved), free, 'any other list takes it');
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
