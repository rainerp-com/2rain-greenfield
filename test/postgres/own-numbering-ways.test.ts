// postgres-suite: postgres-439 (estimate 130 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: every way a record is made gives it its number,
 * once: a form in the browser, the assistant, a button on another record, a
 * move that presses that button, a move that opens a record. All of them pass
 * one writer. And "Give numbers" where some records may not be changed, where
 * there are more than one press gives, and for a person who may not edit.
 *
 * Jobs and orders are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  moveDeclaresLinkedStep,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  copyJob,
  JOBS,
  makeJob,
  NUMBERED,
  ORDERS,
  WAYS_SETUP,
} from '../helpers/own-numbering-fixture.js';
import { manyRows, tableOf } from '../helpers/many-rows.js';
import { listPress } from '../helpers/engine-press.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NUMBER = `${N}field.${JOBS}_job_number`;

test(
  'every way a record is made numbers it once',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'own-numbering-ways',
      async ({ connection: c, pool }) => {
        const made = composeSteps([...WAYS_SETUP, NUMBERED.jobs]);
        const app = await startComposedApplication({
          compiledApplication: installableRelease(
            made.changes.map(({ patch }) => patch),
          ),
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          port: 0,
          tenantSlug: 'own-numbering-ways',
        });
        const world = worldOver(app.runtime, String(c.database));
        const jobs = async () =>
          (await world.list(`${N}query.${JOBS}_list`)).map(
            ({ values }) =>
              [
                values[`${N}field.${JOBS}_title`],
                values[NUMBER] ?? null,
              ] as const,
          );
        const numberOf = async (title: string) =>
          (await jobs()).filter(([one]) => one === title).map(([, n]) => n);
        const create = (title: string, channel: 'AGENT' | 'UI') =>
          world.invoke(
            `${JOBS}_create`,
            {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: { [`${N}field.${JOBS}_title`]: title },
              relations: {},
            },
            { channel },
          );
        /** A move that does more, reviewed first, as its page does it. */
        const move = async (recordId: string, action: string) => {
          const operationId = `${N}operation.${ORDERS}_action_${action}`;
          return app.runtime.entry.run(MANAGER, async (view) => {
            assert.ok(moveDeclaresLinkedStep(view, operationId));
            const reviewed =
              await app.runtime.operationGateway.prepareMoveReview(
                view,
                app.runtime.operationMediation.issueInvocation(view, 'UI'),
                operationId,
                recordId,
                COMPANY,
              );
            assert.ok(reviewed.grant, JSON.stringify(reviewed));
            const press = () =>
              app.runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: reviewed.input ?? null,
                  idempotencyKey: recordId,
                  confirmationGrant: reviewed.grant ?? null,
                },
                app.runtime.operationMediation.issueInvocation(view, 'UI'),
              );
            assert.equal((await press()).outcome, 'succeeded');
            // The same request again answers as it did, and makes nothing.
            assert.equal((await press()).outcome, 'succeeded');
          });
        };
        const order = async (name: string) =>
          (await world.create(ORDERS, { name })).recordId;
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');

          await t.test(
            'typed in a form, which does not ask for it',
            async () => {
              await page.goto(
                `${app.baseUrl}/?surface=${N}surface.${JOBS}_form&${N}parameter.${JOBS}_get_legal_entity_scope=${COMPANY}`,
              );
              const form = page.locator('main form').filter({
                has: page.getByLabel(/^Title/u),
              });
              assert.equal(await form.getByLabel(/Job number/u).count(), 0);
              await form.getByLabel(/^Title/u).fill('By hand');
              await page.locator('[data-record-form-save]').click();
              await page.waitForLoadState('load');
              assert.match(await said(), /J-0101/u);
              assert.deepEqual(await numberOf('By hand'), ['J-0101']);
            },
          );
          await t.test('by the assistant', async () => {
            const done = await create('Asked', 'AGENT');
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.deepEqual(await numberOf('Asked'), ['J-0102']);
          });
          await t.test(
            'by a button of another record, each press',
            async () => {
              const recordId = await order('Raised');
              const button = makeJob(made.authored).split(':operation.')[1]!;
              for (let press = 0; press < 2; press += 1) {
                const done = await world.invoke(button, {
                  recordId,
                  expectedRevision: (await world.read(ORDERS, recordId))
                    .revision,
                });
                assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              }
              assert.deepEqual((await numberOf('Raised')).sort(), [
                'J-0103',
                'J-0104',
              ]);
            },
          );
          await t.test('by a move that presses the button', async () => {
            await move(await order('Accepted'), 'accept');
            assert.deepEqual(await numberOf('Accepted'), ['J-0105']);
          });
          await t.test('by a move that opens a record', async () => {
            const recordId = await order('Inspected');
            const input = {
              recordId,
              expectedRevision: (await world.read(ORDERS, recordId)).revision,
            };
            const idempotencyKey = randomUUID();
            for (let press = 0; press < 2; press += 1)
              assert.equal(
                (
                  await world.invoke(`${ORDERS}_action_inspect`, input, {
                    idempotencyKey,
                  })
                ).outcome,
                'succeeded',
              );
            assert.deepEqual(await numberOf('Inspected'), ['J-0106']);
          });

          await t.test(
            'a record its stage locks is left out and said so; the others get theirs',
            async () => {
              const { rows: columns } = await pool.query<{
                name: string;
                column: string;
              }>(
                `SELECT c.table_name AS name, c.column_name AS column
                   FROM information_schema.columns c
                  WHERE c.table_schema = 'north_star_module'
                    AND c.data_type IN ('text', 'character varying')
                    AND EXISTS (SELECT 1 FROM information_schema.columns r
                                 WHERE r.table_schema = c.table_schema AND r.table_name = c.table_name
                                   AND r.column_name = 'legal_entity_id')`,
              );
              let place = '';
              for (const { name, column } of columns)
                if (
                  !place &&
                  (
                    await pool.query(
                      `SELECT 1 FROM north_star_module."${name}" WHERE "${column}" = 'J-0106'`,
                    )
                  ).rowCount
                )
                  place = `UPDATE north_star_module."${name}" SET "${column}" = NULL WHERE "${column}" = ANY($1::text[])`;
              const [closed] = (
                await world.list(`${N}query.${JOBS}_list`)
              ).filter(({ values }) => values[NUMBER] === 'J-0102');
              assert.equal(
                (
                  await world.invoke(`${JOBS}_action_close`, {
                    recordId: closed!.recordId,
                    expectedRevision: closed!.revision,
                  })
                ).outcome,
                'succeeded',
              );
              // As they were before the type was numbered.
              await pool.query(place, [['J-0101', 'J-0102', 'J-0103']]);
              await page.goto(
                `${app.baseUrl}/?surface=${N}surface.${JOBS}_list`,
              );
              await page
                .getByRole('button', { name: 'Give numbers (3)' })
                .click();
              await page.waitForLoadState('load');
              assert.match(await said(), /none J-0107 to J-0109/u);
              await page.getByRole('button', { name: 'Give numbers' }).click();
              await page.waitForLoadState('load');
              const answer = await said();
              assert.match(
                answer,
                /2 records got their number: J-0107 to J-0108\./u,
              );
              assert.match(
                answer,
                /1 record was left out because records in their stage cannot be changed\./u,
              );
              assert.deepEqual(await numberOf('By hand'), ['J-0107']);
              assert.deepEqual(await numberOf('Asked'), [null]);
              // Nothing was used up by the one left out.
              await create('After', 'UI');
              assert.deepEqual(await numberOf('After'), ['J-0109']);
            },
          );

          await t.test(
            'by a copy of a record, and the same press again makes nothing',
            async () => {
              const done = await create('Original', 'UI');
              const { recordId } = done.readBack!;
              const [number] = await numberOf('Original');
              assert.equal(number, 'J-0110');
              const at = async () =>
                (await world.read(JOBS, recordId)).revision;
              assert.equal(
                (
                  await world.invoke(`${JOBS}_action_close`, {
                    recordId,
                    expectedRevision: await at(),
                  })
                ).outcome,
                'succeeded',
              );
              const input = { recordId, expectedRevision: await at() };
              const idempotencyKey = randomUUID();
              const button = copyJob(made.authored).split(':operation.')[1]!;
              for (let press = 0; press < 2; press += 1)
                assert.equal(
                  (await world.invoke(button, input, { idempotencyKey }))
                    .outcome,
                  'succeeded',
                );
              assert.deepEqual((await numberOf('Original')).toSorted(), [
                'J-0110',
                'J-0111',
              ]);
            },
          );

          await t.test(
            'who may not edit the records is not offered it, and is refused',
            async () => {
              const jobs = listPress(
                app.baseUrl,
                MANAGER.headers,
                JOBS,
                COMPANY,
              );
              const right = (revokedAt: string) =>
                pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at = ${revokedAt} WHERE permission_id = $1`,
                  [`${N}permission.${JOBS}_update`],
                );
              const form: Record<string, string> = {
                ...(await jobs.form()),
                stepKey: randomUUID(),
              };
              assert.ok(form.stepDigest);
              await right('clock_timestamp()');
              try {
                const list = await fetch(
                  `${app.baseUrl}/?surface=${N}surface.${JOBS}_list`,
                  MANAGER,
                );
                assert.equal(list.status, 200);
                assert.doesNotMatch(await list.text(), /step-button/u);
                assert.equal((await jobs.open()).status, 403);
                assert.equal((await jobs.post(form)).status, 403);
                // The engine asks by itself too, whoever calls it.
                const engine = app.runtime.engines.of('giveNumbers')!;
                const own = await app.runtime.entry.run(
                  MANAGER,
                  async (view) => {
                    const list = {
                      entityId: `${N}entity.${JOBS}`,
                      company: COMPANY,
                      recordId: null,
                      rowId: null,
                    };
                    return {
                      may: await engine.may(view, list, {}),
                      there: await engine.there!(view, list),
                      read: await engine.read(
                        view,
                        list,
                        {},
                        { filled: true, search: {} },
                      ),
                    };
                  },
                );
                assert.deepEqual(own, {
                  may: false,
                  there: null,
                  read: { kind: 'refused', reason: 'notAllowed' },
                });
              } finally {
                await right('NULL');
              }
              // From another site, or without its key, it is no press at all.
              for (const [origin, stepKey] of [
                ['https://elsewhere.example', randomUUID()],
                [app.baseUrl, ''],
              ] as const)
                assert.equal(
                  (await jobs.post({ ...form, stepKey }, origin)).status,
                  400,
                );
              assert.deepEqual(await numberOf('Asked'), [null]);
            },
          );

          await t.test(
            'one press goes on over three parts, and the last page says what all of them did and left out',
            async (sub) => {
              // “Asked” is closed and the oldest; sixty more from before.
              const [open] = (
                await world.list(`${N}query.${JOBS}_list`)
              ).filter(({ values }) => values[NUMBER] === 'J-0109');
              const table = await tableOf(pool, open!.recordId);
              const number = table.columns.find(
                (name) => table.row[name] === 'J-0109',
              )!;
              await manyRows(pool, table, 60, { [number]: 'NULL' });
              let presses = 0;
              page.on('request', (request) => {
                if (/^stepButton=/u.test(request.postData() ?? ''))
                  presses += 1;
              });
              await page.goto(
                `${app.baseUrl}/?surface=${N}surface.${JOBS}_list`,
              );
              await page
                .getByRole('button', { name: /^Give numbers/u })
                .click();
              await page.waitForLoadState('load');
              // The time of a press is used up at every look at the clock.
              const now = performance.now.bind(performance);
              let late = 0;
              const clock = sub.mock.method(
                performance,
                'now',
                () => now() + (late += 4_000),
              );
              await page.getByRole('button', { name: 'Give numbers' }).click();
              await page
                .getByText('1 record of “Jobs” still has no number.')
                .waitFor({ timeout: 120_000 });
              clock.mock.restore();
              const last = await said();
              assert.match(
                last,
                /60 records got their number: J-0112 to J-0171\. 1 record was left out because records in their stage cannot be changed\..*1 record of “Jobs” still has no number\./u,
              );
              // The button, the yes and the two parts after it.
              assert.equal(presses, 4);
              assert.deepEqual(await numberOf('Asked'), [null]);
            },
          );
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
