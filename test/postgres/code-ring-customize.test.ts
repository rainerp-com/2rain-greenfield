// postgres-suite: postgres-918 (estimate 265 s)
/**
 * RING-1: the life of a ring in Customize, on made-up record types. A program
 * without one goes on as it did; one press proposes what it could state; agreed,
 * it is held to that; another change beside it, and a step back to the release
 * before, work as ever; taken off, its boxes are a person's again. And a live
 * workflow gets its statement by one press, and a run that breaks it stops.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { DAY, J, levyOver250, trade } from '../helpers/workflow-flow-levy.js';
import {
  companyOf,
  entity,
  field,
  query,
  state,
} from '../helpers/workflow-flow-world.js';

const CASK = entity('cask');
const block = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'cask-grade',
  label: 'Cask grade',
  description: 'How a cask is graded.',
  inputs: [{ key: 'wood', label: 'Wood', type: 'text' }],
  outputs: [{ key: 'grade', label: 'Grade', type: 'text' }],
  body: "return { grade: input.wood === 'oak' ? 'large' : input.wood === 'stray' ? 'enormous' : 'small' };",
  examples: [
    { label: 'oak', input: { wood: 'oak' }, output: { grade: 'large' } },
  ],
  uses: [
    {
      entityId: CASK,
      inputs: [{ port: 'wood', fieldId: field('cask_wood') }],
      sets: [{ port: 'grade', fieldId: field('cask_grade'), when: 'always' }],
      guards: [],
    },
  ],
});
/** It sleeps a day, or four where the outing was long: its example is short. */
const naps = () => {
  const { trigger, fixtures } = levyOver250();
  const { event } = fixtures[0]!;
  const read = {
    recordId: event.recordId,
    [companyOf('outing_get')]: event.legalEntityId,
  };
  return {
    ...{ workflowId: 'naps', trigger },
    grants: { operations: [], queries: [query('outing_get')] },
    body: `
      const outing = sdk.query(${J(query('outing_get'))}, { recordId: event.recordId, ${J(companyOf('outing_get'))}: event.legalEntityId }).records[0];
      sdk.sleep(Number(outing?.values[${J(field('outing_hours_used'))}]) > 300 ? ${String(4 * DAY)} : ${String(DAY)});
    `,
    fixtures: [
      {
        event: { ...event, toStateId: state('outing_back') },
        effects: [
          {
            call: { kind: 'query', id: query('outing_get'), input: read },
            result: {
              outcome: 'exact',
              records: [
                {
                  ...{ recordId: event.recordId, revision: 2 },
                  values: { [field('outing_hours_used')]: '260' },
                },
              ],
            },
          },
          { call: { kind: 'sleep', milliseconds: DAY }, result: null },
        ],
      },
    ],
  };
};

test(
  'a ring is proposed, agreed, held, kept beside other changes, stepped back from and taken off',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'code-ring-customize',
      async ({ connection, pool }) => {
        const desk = await flowDesk(connection, pool, 'rings', ['outing']);
        const { service, world } = desk;
        const gradeOf = async (wood: string, grade = '') => {
          const { recordId } = await world.create('custom_cask', {
            ...{ name: `Of ${wood}`, wood },
            ...(grade && { grade }),
          });
          return (await world.read('custom_cask', recordId)).values[
            field('cask_grade')
          ];
        };
        const held = { code: 'MODULE_LOGIC_RING_REFUSED' };
        try {
          await desk.publish({
            kind: 'addRecordType',
            label: 'Cask',
            companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text' },
              { label: 'Wood', type: 'text' },
              { label: 'Grade', type: 'text' },
            ],
          });
          await desk.publish({ kind: 'saveLogicBlock', block });

          await t.test('without a ring: what it always did', async () => {
            assert.equal(await gradeOf('stray'), 'enormous');
          });

          let stated = '';
          const narrower = () => ({
            ...(JSON.parse(stated) as object),
            answers: { grade: { kind: 'oneOf', values: ['large', 'small'] } },
          });
          await t.test('one press proposes, and records nothing', async () => {
            const before = (await service.status()).patches.length;
            const proposed = await service.proposeCodeRing(block);
            assert.ok(typeof proposed !== 'string', String(proposed));
            assert.match(proposed.gave, /^Grade: "large", "small"$/u);
            stated = proposed.ring;
            assert.equal((await service.status()).patches.length, before);
          });

          await t.test('agreed and narrower, it is held to it', async () => {
            const ring = narrower();
            const draft = await service.draft(
              { kind: 'saveLogicBlock', block: { ...block, ring } },
              'visualBuilder',
            );
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            assert.match(draft.renderedDiff, /Grade is one of “large”/u);
            await service.approve(draft.patchId);
            assert.equal(
              (await service.activate(draft.patchId)).status,
              'activated',
            );
            assert.equal(await gradeOf('oak'), 'large');
            await assert.rejects(gradeOf('stray'), held);
            await assert.rejects(gradeOf(''), held);
          });

          await t.test(
            'a step back, forward again, and another change',
            async () => {
              // The release before: the program stated nothing, and goes on so.
              assert.equal((await service.rollback()).status, 'rolledBack');
              assert.equal(await gradeOf('stray'), 'enormous');
              await desk.publish({
                kind: 'saveLogicBlock',
                block: { ...block, ring: narrower() },
              });
              await assert.rejects(gradeOf('stray'), held);
              // The stored ring is read again with the next change of the design.
              await desk.publish({
                kind: 'addField',
                entity: CASK,
                field: { label: 'Note', type: 'text' },
              });
              await assert.rejects(gradeOf('stray'), held);
              assert.equal(await gradeOf('oak'), 'large');
            },
          );

          await t.test('taken off, the box is a person’s again', async () => {
            await desk.publish({
              ...{ kind: 'removeCompanyRule', logicBlockId: 'cask-grade' },
            });
            assert.equal(await gradeOf('stray', 'by hand'), 'by hand');
          });

          await t.test(
            'a live workflow states itself by one press',
            async () => {
              const made = naps();
              await desk.automate(made as never);
              const at = trade(desk);
              const last = async (outing: string) =>
                (await desk.runs(outing)).at(-1)!;
              const long = await at.back('Before', '310');
              assert.equal((await last(long.outing)).status, 'WAITING');

              const draft = await service.proposeWorkflowStates('naps');
              assert.ok(draft.status === 'drafted', JSON.stringify(draft));
              assert.match(
                draft.renderedDiff,
                /it fills in nothing; it waits for time to pass, at most 1 day at once/u,
              );
              await service.approve(draft.patchId, draft.workflowReviewDigest);
              assert.equal(
                (await service.activate(draft.patchId)).status,
                'activated',
              );
              const short = await at.back('Short', '260');
              assert.equal((await last(short.outing)).status, 'WAITING');
              const broke = await last((await at.back('Long', '310')).outing);
              assert.deepEqual(
                [broke.status, broke.reason],
                ['QUARANTINED', 'permanent-guest-failure'],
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
