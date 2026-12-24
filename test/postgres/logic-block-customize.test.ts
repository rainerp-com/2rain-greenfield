// postgres-suite: postgres-267 (estimate 182 s)
/**
 * SANDBOXED-LOGIC-1 on PostgreSQL: a calculation through the in-app Customize
 * path. The form's draft with a failing example records nothing; the
 * scripted assistant proposes the same member, reads the failure and repairs
 * it; a different person's approval runs every example again in the sandbox
 * and refuses when one no longer returns its expected output (here the
 * child claims a pass the returned values contradict); the approved block is
 * activated into the release, and saving the same ID again is its next
 * version. The approval check is the expected-red control
 * (test/evidence/SANDBOXED-LOGIC-1.expected-red.json).
 */
import assert from 'node:assert/strict';
import { fork, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { canonicalize } from '../../packages/canonical-model/src/index.js';
import { SANDBOX_PROTOCOL_VERSION } from '../../packages/customization/src/sandbox.js';
import * as customization from '../../packages/customization/src/index.js';
import { scriptedDrafter } from '../helpers/drafting-kind-choice.js';
import { RENTAL_CHARGE } from '../helpers/logic-block-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const member = { kind: 'saveLogicBlock', block: RENTAL_CHARGE } as const;
const failing = {
  kind: 'saveLogicBlock',
  block: {
    ...RENTAL_CHARGE,
    examples: [
      RENTAL_CHARGE.examples[0]!,
      {
        ...RENTAL_CHARGE.examples[1]!,
        output: { ...RENTAL_CHARGE.examples[1]!.output, charge: 7084 },
      },
    ],
  },
} as const;

test(
  'a calculation is drafted by the form or the assistant only when its examples pass, and approved only when they pass again',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'logic-block-customize',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'logic-block-customize',
        };
        // The approval-time child, when told to, claims every example passed
        // while returning a different charge: only the parent's own
        // comparison of the returned values can refuse it.
        let lie = false;
        const launches: string[] = [];
        const sandboxLaunch = (
          path: string,
          execArgv: readonly string[],
          env: NodeJS.ProcessEnv,
        ): ChildProcess => {
          launches.push(path);
          if (!(lie && path.endsWith('logic-block-draft-worker.ts')))
            return fork(path, [], {
              env,
              execArgv: [...execArgv],
              serialization: 'advanced',
              stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
            });
          const child = new EventEmitter() as ChildProcess;
          Object.assign(child, {
            kill: () => true,
            send: () => {
              setImmediate(() =>
                child.emit('message', {
                  protocol: SANDBOX_PROTOCOL_VERSION,
                  response: JSON.stringify({
                    status: 'passed',
                    examples: RENTAL_CHARGE.examples.map((example) => ({
                      label: example.label,
                      passed: true,
                      expected: example.output,
                      actual: {
                        values: {
                          ...example.output,
                          charge: Number(example.output.charge) + 1,
                        },
                      },
                    })),
                  }),
                }),
              );
              return true;
            },
          });
          return child;
        };
        const conversations: string[] = [];
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService({
          ...options,
          sandboxLaunch,
          draftingProvider: () =>
            Promise.resolve(
              scriptedDrafter([
                (conversation) => {
                  conversations.push(JSON.stringify(conversation));
                  return {
                    toolCalls: [
                      {
                        name: customization.DRAFT_CUSTOMIZATION_TOOL,
                        input: failing,
                      },
                    ],
                  };
                },
                (conversation) => {
                  conversations.push(JSON.stringify(conversation));
                  return {
                    toolCalls: [
                      {
                        name: customization.DRAFT_CUSTOMIZATION_TOOL,
                        input: member,
                      },
                    ],
                  };
                },
              ]),
            ),
        });
        try {
          const before = (await opened.service.status()).patches.length;
          // The Customize form: a failing example records nothing.
          const refused = await opened.service.draft(failing, 'visualBuilder');
          assert.equal(refused.status, 'invalid', JSON.stringify(refused));
          assert.match(
            (refused as { issues: readonly string[] }).issues.join(' '),
            /two-day minimum with 15% off” expected .*7084.* but got .*7083/u,
          );
          assert.equal((await opened.service.status()).patches.length, before);
          // "Run examples" checks without recording.
          const check = await opened.service.checkLogicBlock(RENTAL_CHARGE);
          assert.equal(check.status, 'passed', JSON.stringify(check));
          assert.equal((await opened.service.status()).patches.length, before);

          // The assistant proposes the same member, reads the failing
          // example and repairs it through the same draft.
          const drafted = await opened.service.draftFromRequest(
            'Calculate rental charges using our weekend rates, a two-day minimum and customer discounts.',
          );
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          assert.match(conversations.at(-1) ?? '', /expected .*7084/u);
          const { patchId, renderedDiff } = drafted as {
            patchId: string;
            renderedDiff: string;
          };
          assert.match(renderedDiff, /Adds calculation “Rental charge”/u);
          assert.match(
            renderedDiff,
            /cannot read other records, post, approve/u,
          );
          assert.match(
            renderedDiff,
            /Example “Friday to Sunday, no discount”/u,
          );
          const form = customization.logicBlockFromForm(
            customization.logicBlockForm(RENTAL_CHARGE),
          );
          assert.equal(canonicalize(form), canonicalize(member));

          // Approval runs every example again; a contradicted pass refuses.
          lie = true;
          await assert.rejects(
            () => opened.service.approve(patchId),
            (error: { code?: string; message?: string }) => {
              assert.equal(
                error.code,
                'CUSTOMIZE_LOGIC_BLOCK_EXAMPLE_FAILED',
                'a calculation whose example failed at approval was approved',
              );
              assert.match(
                error.message ?? '',
                /expected .*40000.* but got .*40001/u,
              );
              return true;
            },
          );
          lie = false;
          const approvals = launches.filter((path) =>
            path.endsWith('logic-block-draft-worker.ts'),
          ).length;
          await opened.service.approve(patchId);
          assert.equal(
            launches.filter((path) =>
              path.endsWith('logic-block-draft-worker.ts'),
            ).length,
            approvals + 1,
            'approval did not run the examples again',
          );
          const activation = await opened.service.activate(patchId);
          assert.equal(
            activation.status,
            'activated',
            JSON.stringify(activation),
          );

          // The same ID again is the block's next version in the lineage.
          const next = await opened.service.draft(
            {
              kind: 'saveLogicBlock',
              block: { ...RENTAL_CHARGE, label: 'Rental charge with minimum' },
            },
            'visualBuilder',
          );
          assert.equal(next.status, 'drafted', JSON.stringify(next));
          assert.match(
            (next as { renderedDiff: string }).renderedDiff,
            /Updates calculation “Rental charge with minimum” \(rental-charge\)/u,
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
