// postgres-suite: postgres-843 (estimate 500 s)
/**
 * CODE-FLOW-1: a workflow reads a company's own query, whole for its robot and
 * for its approver or not at all; and it stops no change of the company, also
 * when the query goes or its own examples no longer pass.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import {
  dayForEach,
  dearLevies,
  heavyQuillons,
} from '../helpers/workflow-flow-query.js';
import { probeAfterYes } from '../helpers/workflow-flow-walls.js';
import { entity, field } from '../helpers/workflow-flow-world.js';

test(
  'a workflow reads through a query of its company, and rests without it',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-company-query',
      async ({ connection, pool }) => {
        // Nobody who counts here may read levies.
        const desk = await flowDesk(connection, pool, 'flows', [
          'zibbet',
          'quillon',
          'probe',
        ]);
        const make = async (type: string, values: Record<string, string>) =>
          (await desk.world.create(`custom_${type}`, values)).recordId;
        const cards = async () =>
          new Map(
            (await desk.service.workflows()).map((one) => [
              one.workflowId,
              'rests' in one ? one.rests : null,
            ]),
          );
        const open = async (record: string) =>
          (
            await desk.as('manager', (answers, view) =>
              answers.open(view, { record }),
            )
          ).rows;
        try {
          const queries = [heavyQuillons(), dearLevies()].map((block) => ({
            kind: 'saveLogicBlock',
            block,
          }));
          for (const change of queries) await desk.publish(change);

          await t.test(
            'the approver reads which lists it reads through the query, and each heavy quillon is proposed',
            async () => {
              const draft = await desk.automate(
                dayForEach('heavy-quillons', 'day-for-heavy'),
                queries,
              );
              assert.match(
                JSON.stringify(draft),
                /“Heavy quillons”, your own query, and through it “Quillon”/u,
              );
              const [heavy, light] = [
                await make('quillon', { name: 'Heavy', weight: '12.5' }),
                await make('quillon', { name: 'Light', weight: '3' }),
              ];
              const zibbet = await make('zibbet', { name: 'Starts it' });
              await desk.work();
              const [run] = await desk.runs(zibbet, 'day-for-heavy');
              assert.equal(run?.status, 'WAITING', JSON.stringify(run));
              assert.equal((await open(heavy)).length, 1);
              assert.equal((await open(light)).length, 0);
            },
          );

          await t.test(
            'a list beneath the query that they may not read stops the run in words, and nothing of it is kept',
            async () => {
              await make('levy', { name: 'Dear', price: '150' });
              await desk.automate(
                dayForEach('dear-levies', 'day-for-dear'),
                queries,
              );
              const zibbet = await make('zibbet', { name: 'Refused' });
              await desk.work();
              const [run] = await desk.runs(zibbet, 'day-for-dear');
              assert.deepEqual(
                [run?.status, run?.reason, run?.journal],
                ['SUSPENDED', 'current-policy-refused', []],
              );
              const [other] = await desk.runs(zibbet, 'day-for-heavy');
              assert.equal(other?.status, 'WAITING');
            },
          );

          await t.test(
            'the query is taken off: that goes live, and what read it rests and says so',
            async () => {
              await desk.publish({
                kind: 'removeCompanyRule',
                logicBlockId: 'dear-levies',
              });
              const told = await cards();
              assert.equal(told.get('day-for-heavy'), null);
              assert.match(
                String(told.get('day-for-dear')),
                /It reads company\.query:source\.dear-levies, and no engine/u,
              );
            },
          );

          await t.test(
            'probes are numbered from now on: that goes live, and the workflow that names them itself rests',
            async () => {
              await desk.automate(probeAfterYes());
              assert.equal((await cards()).get('probe-after-yes'), null);
              await desk.publish({
                kind: 'declareNumbering',
                entity: entity('probe'),
                numberField: field('probe_name'),
                prefix: 'P',
                start: '0001',
              });
              const told = await cards();
              assert.equal(told.get('day-for-heavy'), null);
              assert.match(
                String(told.get('probe-after-yes')),
                /examples no longer pass/u,
              );
              const quillon = await make('quillon', { name: 'After it' });
              await desk.work();
              assert.equal(
                (await desk.runs(quillon, 'probe-after-yes')).length,
                0,
              );
            },
          );
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
