// postgres-suite: postgres-357 (estimate 201 s)
/**
 * JOB-RIGHT-1 on PostgreSQL: a stored record's link cannot take what was agreed
 * away from its job, nor add to it. Customize offers no such action yet, so it
 * is placed as design data beside the owner's rule.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { shipped } from '../helpers/part-pairs-company.js';
import {
  JOBS,
  KEPT_RULES,
  KEPT_SETUP,
  SECTIONS,
} from '../helpers/kept-records-fixture.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { N, relation, type Json } from '../helpers/proof-world.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import { timeWorld } from '../helpers/time-clock-world.js';

const SET_JOB = `${SECTIONS}_set_job`;
const KEEPS =
  /MODULE_RECORD_KEPT.*While its Jobs is Agreed or Closed it stays as it was agreed, with its lines\. Nothing was changed\. To change it, first use “Back to quote” on the Jobs\./su;
const JOINS =
  /MODULE_RECORD_KEPT.*While a Jobs is Agreed or Closed, no Sections record joins it or leaves it\. Nothing was changed\./su;

test('no section is linked away from an agreed job, or to one', async () => {
  const { authored } = composeSteps([...KEPT_SETUP, ...KEPT_RULES]);
  authored.package = shipped().package;
  // Design data no change kind writes yet: a link set on a stored record,
  // without the stage an edit asks for, so that the rule alone has to answer.
  const operations = authored.operations as Json[];
  const update = {
    ...operations.find(
      (o) => o.operationId === `${N}operation.${SECTIONS}_update`,
    )!,
  };
  delete update.precondition;
  operations.push({
    ...update,
    operationId: `${N}operation.${SET_JOB}`,
    label: 'Set the job',
    confirmation: 'humanRequired',
    effect: {
      ...(update.effect as Json),
      kind: 'setRelationEffect',
      relationId: relation(`${SECTIONS}_job`),
    },
  });
  const release = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
  const { world } = await timeWorld('kept-links', release);
  const press = (operation: string, id: string, more: Json = {}) =>
    refusal(
      world.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (view) => {
          const operationId = `${N}operation.${operation}`;
          const input = {
            recordId: id,
            expectedRevision: (
              await world.read(
                operation.startsWith(SECTIONS) ? SECTIONS : JOBS,
                id,
              )
            ).revision,
            ...more,
          } as never;
          return world.runtime.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: randomUUID(),
              confirmationGrant:
                world.runtime.operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                ),
            },
            world.runtime.operationMediation.issueInvocation(
              view,
              'UI',
              COMPANY,
            ),
          );
        },
      ),
    );
  const job = async (agreed: boolean) => {
    const { recordId } = await world.create(JOBS, { name: 'Gate' });
    if (agreed)
      assert.equal(await press(`${JOBS}_action_agree`, recordId), 'done');
    return recordId;
  };
  const section = async (of: string | null, included: boolean) => {
    const { recordId } = await world.create(
      SECTIONS,
      { name: 'North', amount: '10000' },
      of ? { job: of } : {},
    );
    if (included)
      assert.equal(await press(`${SECTIONS}_action_include`, recordId), 'done');
    return recordId;
  };
  const quote = await job(false);
  const agreed = await job(true);
  const later = await job(false);
  const north = await section(later, true);
  const waiting = await section(later, false);
  const free = await section(null, false);
  const chosen = await section(quote, true);
  assert.equal(await press(`${JOBS}_action_agree`, later), 'done');
  for (const [what, id, target, says] of [
    ['an agreed section to a quote', north, quote, KEEPS],
    ['an agreed section to nothing', north, null, KEEPS],
    ['a waiting section away', waiting, quote, JOINS],
    ['a new section to an agreed job', free, agreed, JOINS],
    ['a section of a quote to an agreed job', chosen, agreed, KEEPS],
  ] as const)
    assert.match(await press(SET_JOB, id, { target }), says, what);
  // Undo: back to a quote, and it moves.
  assert.equal(await press(`${JOBS}_action_back_to_quote`, later), 'done');
  assert.equal(await press(SET_JOB, north, { target: quote }), 'done');
});
