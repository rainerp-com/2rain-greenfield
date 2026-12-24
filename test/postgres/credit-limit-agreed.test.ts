// postgres-suite: postgres-357 (estimate 170 s)
/**
 * CREDIT-LIMIT-2 on PostgreSQL, the design read's D1, D2 and D4, on projects
 * that are agreed in phases and billed in shares, for a customer type and a
 * limit of the company's own. The rule goes live over customers that stand at
 * 0. Projects are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { NS, PARENT, PROJECT } from '../helpers/billed-shares-fixture.js';
import { sharesWorld } from '../helpers/billed-shares-world.js';
import {
  creditProjects,
  LINE,
  projectRule,
  SMALL,
  smallRule,
} from '../helpers/credit-limit-projects.js';
import { installableRelease } from '../helpers/combined-business.js';
import { DOCGEN_BILL } from '../helpers/docgen-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const f = DOCGEN_BILL.field;
const rule = projectRule({
  // What a request says itself is never kept.
  atZero: 999,
});

test('agreed work and the limit', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'credit-agreed',
    async ({ connection: c, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'credit-agreed',
      };
      const compiledApplication = installableRelease(creditProjects as never);
      const app = await startComposedApplication({
        ...options,
        port: 0,
        compiledApplication,
      });
      const opened = await openCustomizeService({
        ...options,
        compiledApplication,
      });
      try {
        const w = await sharesWorld(app.runtime, pool, String(c.database));
        const client = async (name: string, limit: string | null) =>
          w.made('custom_client_create', {
            relations: {},
            values: {
              [f('client_name')]: name,
              ...(limit !== null && { [LINE]: limit }),
            },
          });
        const press = async (id: string, action: string) =>
          w.said(
            w.world.invoke(`custom_project_action_${action}`, {
              recordId: id,
              expectedRevision: await w.revision(PROJECT, id),
            }),
          );
        const write = async (
          type: 'custom_project' | 'custom_project_lines',
          what: 'update' | 'archive' | 'restore',
          id: string,
          patch?: object,
        ) =>
          w.said(
            w.world.invoke(`${type}_${what}`, {
              recordId: id,
              expectedRevision: await w.revision(`${NS}entity.${type}`, id),
              ...(patch && { patch }),
            } as never),
          );
        const amount = (line: string, value: string) =>
          write('custom_project_lines', 'update', line, {
            [f('project_lines_agreed')]: value,
          });
        const lineOf = async (project: string, value: string) =>
          w.said(
            w.made('custom_project_lines_create', {
              legalEntityId: COMPANY,
              values: {
                [f('project_lines_line_number')]: '9',
                [f('project_lines_phase')]: 'Extra',
                [f('project_lines_agreed')]: value,
              },
              relations: { [PARENT]: project },
            }),
          );
        /** The limit is asked by the refusal of one cent too much. */
        const room = async (of: string, value: string) => {
          const probe = await w.project('Probe', [['P', value]], of);
          const said = await press(probe.id, 'agree');
          if (said === 'done') await press(probe.id, 'cancel');
          return said;
        };

        const goLive = async (change: unknown) => {
          const drafted = await opened.service.draft(change, 'visualBuilder');
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await opened.service.approve(drafted.patchId);
          const live = await opened.service.activate(drafted.patchId);
          assert.equal(live.status, 'activated', JSON.stringify(live));
          return drafted.renderedDiff;
        };
        const old: string[] = [];
        await t.test(
          'ten customers at 0 have no limit before and after the rule goes live',
          async () => {
            for (let k = 0; k < 10; k += 1)
              old.push(await client(`Old ${String(k)}`, '0'));
            const limited = await client('Limited', '500');
            const drafted = await opened.service.draft(rule, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            const says =
              /Customers with 0 as their credit limit: 10 when this was drafted\. .* every 0 that stands there becomes empty, which goes on meaning no limit\./u;
            assert.match(drafted.renderedDiff, says);
            assert.match(
              (await opened.service.reviewChange(drafted.patchId)).renderedDiff,
              says,
            );
            assert.match(
              (await opened.service.approve(drafted.patchId)).renderedDiff,
              says,
            );
            const live = await opened.service.activate(drafted.patchId);
            assert.equal(live.status, 'activated', JSON.stringify(live));
            const { rows } = await pool.query<{ limit: string | null }>(
              `SELECT ${w.col(DOCGEN_BILL.client, LINE)}::text AS limit FROM ${w.table(DOCGEN_BILL.client)}
                WHERE record_id = ANY($1::uuid[]) OR record_id = $2 ORDER BY 1`,
              [old, limited],
            );
            assert.deepEqual(
              rows.map(({ limit }) => limit && Number(limit)),
              [500, ...Array<null>(10).fill(null)],
            );
            for (const [k, one] of old.entries())
              assert.equal(
                await room(one, '1000000'),
                'done',
                `customer ${String(k)}`,
              );
            // Only a 0.00 somebody enters now is nothing on credit.
            const set = await w.world.invoke('custom_client_update', {
              recordId: old[0]!,
              expectedRevision: await w.revision(DOCGEN_BILL.client, old[0]!),
              patch: { [LINE]: '0' },
            });
            assert.equal(set.outcome, 'succeeded');
            assert.match(
              await room(old[0]!, '0.01'),
              /The limit is CAD 0\.00, so CAD 0\.01 is over\./u,
            );
          },
        );

        await t.test(
          'agreed work that begins to count for more is asked again, and less never is',
          async () => {
            const of = await client('Edits', '1000');
            const job = await w.project('Job 1', [['Frame', '100']], of);
            assert.equal(await press(job.id, 'agree'), 'done');
            const [line] = job.lines;
            const over =
              /Job 1 goes over the credit limit of Edits\. .* The limit is CAD 1,000\.00, so CAD (\S+) is over\. Nothing was changed\.$/u;
            assert.equal(
              over.exec(await amount(line!, '10000'))?.[1] ??
                (await amount(line!, '10000')),
              '9,000.00',
            );
            assert.equal(
              over.exec(await amount(line!, '1000.01'))?.[1],
              '0.01',
            );
            assert.equal(await amount(line!, '1000'), 'done');
            // A line that is added counts as an edit, and one brought back.
            assert.equal(over.exec(await lineOf(job.id, '0.01'))?.[1], '0.01');
            assert.equal(await amount(line!, '900'), 'done');
            assert.equal(
              await lineOf(job.id, '100').then((s) => s.length > 0),
              true,
            );
            const extra = (
              await pool.query<{ id: string }>(
                `SELECT record_id::text AS id FROM ${w.table(`${NS}entity.custom_project_lines`)}
                  WHERE ${w.rel(PARENT)}=$1 AND record_id<>$2`,
                [job.id, line],
              )
            ).rows[0]!.id;
            assert.equal(
              await write('custom_project_lines', 'archive', extra),
              'done',
            );
            assert.equal(await amount(line!, '950'), 'done');
            assert.equal(
              over.exec(
                await write('custom_project_lines', 'restore', extra),
              )?.[1],
              '50.00',
            );
            // Another currency is another figure.
            assert.match(
              await write('custom_project', 'update', job.id, {
                [f('project_currency')]: 'USD',
              }),
              /is in USD and the credit limit of the customer is in CAD/u,
            );
            // The limit is lowered below what is agreed: a lower amount goes
            // through although it is still over, a higher one does not.
            await w.world.invoke('custom_client_update', {
              recordId: of,
              expectedRevision: await w.revision(DOCGEN_BILL.client, of),
              patch: { [LINE]: '500' },
            });
            assert.equal(await amount(line!, '800'), 'done');
            assert.equal(over.test(await amount(line!, '801')), false);
            assert.match(await amount(line!, '801'), /CAD 301\.00 is over/u);
            // Work that is not agreed is written freely.
            assert.equal(await press(job.id, 'back'), 'done');
            assert.equal(await amount(line!, '99999'), 'done');
          },
        );

        await t.test('an amount that is not filled in stops', async () => {
          const of = await client('Unknown', '1000');
          const job = await w.project('Job 6', [['Frame', '5']], of);
          assert.equal(await press(job.id, 'agree'), 'done');
          assert.match(
            await amount(job.lines[0]!, null as never),
            /cannot be worked out: “Agreed” is not filled in on Job 6\./u,
          );
          await pool.query(
            `UPDATE ${w.table(`${NS}entity.custom_project_lines`)} SET ${w.col(`${NS}entity.custom_project_lines`, f('project_lines_agreed'))}=NULL WHERE record_id=$1`,
            [job.lines[0]],
          );
          assert.match(
            await room(of, '1'),
            /cannot be worked out: “Agreed” is not filled in on Project Job 6\./u,
          );
          // Filled in again it is asked, and fits.
          assert.equal(await amount(job.lines[0]!, '7'), 'done');
          assert.equal(await room(of, '993'), 'done');
        });

        await t.test(
          'cancelled and archived work leaves the sum at once, and back in it is asked',
          async () => {
            const of = await client('Leaves', '1000');
            const first = await w.project('Job 2', [['Frame', '1000']], of);
            assert.equal(await press(first.id, 'agree'), 'done');
            assert.match(
              await room(of, '1'),
              /agreed and not billed CAD 1,000\.00/u,
            );
            assert.equal(await press(first.id, 'cancel'), 'done');
            assert.equal(await room(of, '1000'), 'done');
            const second = await w.project('Job 3', [['Frame', '1000']], of);
            assert.equal(await press(second.id, 'agree'), 'done');
            assert.equal(
              await write('custom_project_lines', 'archive', second.lines[0]!),
              'done',
            );
            assert.equal(await room(of, '1000'), 'done');
            assert.equal(
              await write('custom_project', 'archive', second.id),
              'done',
            );
            const third = await w.project('Job 4', [['Frame', '600']], of);
            assert.equal(await press(third.id, 'agree'), 'done');
            assert.equal(
              await write('custom_project', 'restore', second.id),
              'done',
            );
            assert.match(
              await write('custom_project_lines', 'restore', second.lines[0]!),
              /agreed and not billed CAD 600\.00, Job 3 CAD 1,000\.00: .* CAD 600\.00 is over/u,
            );
          },
        );

        await t.test('a second type begins no limit again', async () => {
          // old[0] stands at 0.00, entered by a person: it stays so.
          const review = await goLive(smallRule);
          assert.match(review, /Project records count in the same way/u);
          assert.doesNotMatch(review, /Customers with 0/u);
          assert.match(await room(old[0]!, '0.01'), /CAD 0\.01 is over/u);
        });

        await t.test(
          'a step of another action, and a second type, keep to the same limit',
          async () => {
            const of = await client('Steps', '1000');
            const job = await w.project('Job 7', [['Frame', '700']], of);
            const offer = await w.made('custom_offer_create', {
              legalEntityId: COMPANY,
              values: { [`${NS}field.custom_offer_name`]: 'Offer 7' },
              relations: { [`${NS}relation.custom_offer_project`]: job.id },
            });
            const accept = `${NS}operation.custom_offer_action_accept`;
            const manager = {
              headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const accepted = () =>
              w.said(
                app.runtime.entry.run(manager, async (view) => {
                  const { operationGateway: gateway, operationMediation } =
                    app.runtime;
                  const prepared = await gateway.prepareMoveReview(
                    view,
                    operationMediation.issueInvocation(view, 'UI'),
                    accept,
                    offer,
                    COMPANY,
                  );
                  return gateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: accept,
                      input: prepared.input ?? null,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: prepared.grant ?? null,
                    },
                    operationMediation.issueInvocation(view, 'UI'),
                  );
                }),
              );
            const small = await w.made('custom_small_job_create', {
              legalEntityId: COMPANY,
              values: {
                [`${NS}field.custom_small_job_name`]: 'Small 1',
                [`${NS}field.custom_small_job_price`]: '300.01',
              },
              relations: { [`${NS}relation.custom_small_job_client`]: of },
            });
            const smallMove = async (what: string, more: object = {}) =>
              w.said(
                w.world.invoke(`custom_small_job_${what}`, {
                  recordId: small,
                  expectedRevision: await w.revision(SMALL, small),
                  ...more,
                } as never),
              );
            assert.equal(await smallMove('action_take_on'), 'done');
            assert.notEqual(await accepted(), 'done');
            assert.match(
              await press(job.id, 'agree'),
              /agreed and not billed CAD 300\.01, Job 7 CAD 700\.00: .* CAD 0\.01 is over/u,
            );
            const price = (value: string) =>
              smallMove('update', {
                patch: { [`${NS}field.custom_small_job_price`]: value },
              });
            assert.equal(await price('300'), 'done');
            assert.equal(await accepted(), 'done');
            assert.match(
              await price('300.01'),
              /agreed and not billed CAD 700\.00, Small 1 CAD 300\.01: .* CAD 0\.01 is over/u,
            );
          },
        );

        await t.test(
          'a share or a deposit that is billed is not counted twice with its work',
          async () => {
            const of = await client('Shares', '10000');
            const job = await w.project(
              'Job 5',
              [['Frame', '10000', '2000']],
              of,
            );
            assert.equal(await press(job.id, 'agree'), 'done');
            const figures = async () =>
              /credits CAD (\S+), agreed and not billed CAD (\S+), Probe/u
                .exec(await room(of, '0.01'))
                ?.slice(1);
            assert.deepEqual(await figures(), ['0.00', '10,000.00']);
            const { documentId } = await w.press(job, ['40']);
            assert.deepEqual(await figures(), ['0.00', '10,000.00'], 'a draft');
            assert.equal(await w.issue(documentId!, '4000'), 'succeeded');
            assert.deepEqual(await figures(), ['4,000.00', '6,000.00']);
            // What is billed cannot be raised at all.
            assert.match(
              await amount(job.lines[0]!, '10000.01'),
              /on issued invoice/u,
            );
            await w.cancel(documentId!);
            assert.deepEqual(await figures(), ['0.00', '10,000.00']);
          },
        );
      } finally {
        await opened.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
