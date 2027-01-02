// postgres-suite: postgres-685 (estimate 150 s)
/**
 * PARTS-1, slice 2: a workflow that makes a record of a type that no code names.
 * Where the parts are there it sends a box and an answer of them; where they are
 * away the program writes what it leaves out, and what it still sends stops the run
 * with the name of the box and its part. Nothing of it is saved.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { runEnd } from '../../packages/canonical-model/src/run-ends.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withShop } from '../helpers/file-import-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  awayFromTheStart,
  doorsDesign,
  NUDGE,
} from '../helpers/parts-away-doors-world.js';
import { answer, box, N, STAND } from '../helpers/parts-away-world.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';
import type { FlowMade } from '../helpers/workflow-flow-world.js';

const J = JSON.stringify;
const [CALM, GALE, SAND] = [
  answer('wind_calm'),
  answer('wind_gale'),
  answer('ground_sand'),
];
const nudgeName = `${N}field.custom_nudge_name`;

/** It makes a stand as a nudge says: "Gale -", or "Calm Oil" with its care. */
function maker(company: string): FlowMade {
  const get = `${N}query.custom_nudge_get`;
  const made = `${N}operation.custom_kite_stand_create`;
  const scope = `${N}parameter.custom_nudge_get_legal_entity_scope`;
  const recordId = randomUUID();
  const values = {
    [box('name')]: 'By nudge',
    [box('ground')]: SAND,
    [box('wind')]: CALM,
  };
  return {
    workflowId: 'maker',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: NUDGE,
    },
    grants: { operations: [made], queries: [get] },
    body: `
  const nudge = sdk.query(${J(get)}, { recordId: event.recordId, ${J(scope)}: event.legalEntityId }).records[0];
  const [wind, care, dry] = String(nudge?.values[${J(nudgeName)}] ?? '').split(' ');
  if (!wind) return;
  sdk.operation(${J(made)}, { recordId: event.recordId, legalEntityId: event.legalEntityId, relations: {}, values: { ${J(box('name'))}: 'By nudge', ${J(box('ground'))}: ${J(SAND)}, ${J(box('wind'))}: wind === 'Gale' ? ${J(GALE)} : ${J(CALM)}, ...(care === '-' ? {} : { ${J(box('care'))}: care }), ...(dry ? { ${J(box('dry'))}: dry === 'dry' } : {}) } } as never);
`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: NUDGE,
          recordId,
          legalEntityId: company,
        },
        effects: [
          {
            call: {
              kind: 'query',
              id: get,
              input: { recordId, [scope]: company },
            },
            result: {
              outcome: 'exact',
              records: [
                {
                  recordId,
                  revision: 1,
                  values: { [nudgeName]: 'Calm - dry' },
                },
              ],
            },
          },
          {
            call: {
              kind: 'operation',
              id: made,
              input: {
                recordId,
                legalEntityId: company,
                relations: {},
                values: { ...values, [box('dry')]: true },
              },
            },
            result: {
              outcome: 'succeeded',
              readBack: { recordId, revision: 1, values: {} },
            },
          },
        ],
      },
    ],
  };
}

for (const away of [false, true])
  test(
    `a workflow, with the parts ${away ? 'away' : 'there'}`,
    { timeout: 600_000 },
    async () => {
      const design = doorsDesign();
      const release = away
        ? awayFromTheStart(design)
        : rentalApplication(design as never, customPermissionBindings(design));
      await withShop(async (w) => {
        const { app, pool, scope: company } = w.f;
        const { host, port, user, database } = pool.options;
        const desk = await deskOver(
          app.runtime,
          {
            compiledApplication: release as never,
            databaseUrl: `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
            tenantSlug: 'order-entry',
          },
          { host, port, user, database } as never,
          pool,
          ['nudge', 'kite_stand'],
          () => ({ authored: design }),
        );
        try {
          await desk.automate(maker(company));
          /** What the nudge came to: the stand, or why there is none. */
          const made = async (what: string) => {
            const recordId = randomUUID();
            const done = await app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                app.runtime.operationGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: `${N}operation.custom_nudge_create`,
                    input: {
                      recordId,
                      legalEntityId: company,
                      relations: {},
                      values: { [nudgeName]: what },
                    },
                    idempotencyKey: randomUUID(),
                    confirmationGrant: null,
                  } as never,
                  app.runtime.operationMediation.issueInvocation(view, 'UI'),
                ),
            );
            assert.equal(done.outcome, 'succeeded');
            await desk.work();
            const stand = (await w.live(STAND)).find(
              (one) => one.record_id === recordId,
            );
            const { rows } = await pool.query<{
              status: string;
              reason: string | null;
            }>(
              'SELECT status, reason FROM platform.workflow_runs ORDER BY created_at DESC LIMIT 1',
            );
            return stand
              ? ['care', 'dry', 'wind'].map(
                  (name) => stand[physicalNameFor('column', box(name))],
                )
              : [rows[0]!.status, runEnd(rows[0]!.reason!).words];
          };
          if (!away) {
            assert.deepEqual(await made('Gale Oil wet'), ['Oil', false, GALE]);
            assert.deepEqual(await made('Calm - dry'), [null, true, CALM]);
            return;
          }
          // What it leaves out is written, and the filler itself is taken.
          for (const what of ['Calm -', 'Calm - dry'])
            assert.deepEqual(await made(what), [null, true, CALM]);
          for (const [what, name, part] of [
            ['Gale -', 'Gale', 'Gales'],
            ['Calm Oil', 'Care', 'Tips'],
            ['Calm - wet', 'Dry', 'Tips'],
          ] as const) {
            const [status, words] = await made(what);
            assert.equal(status, 'QUARANTINED', String(words));
            assert.match(
              String(words),
              new RegExp(
                `^“${name}” belongs to “${part}”, which this company does not have\\. Nothing was saved\\. `,
                'u',
              ),
            );
          }
        } finally {
          await desk.close();
        }
      }, release as never);
    },
  );
