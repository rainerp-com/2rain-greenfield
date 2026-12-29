// postgres-suite: postgres-367 (estimate 150 s)
/**
 * RECORD-FOLLOWS-1, code review: every door that changes a first record. A
 * button that makes an order with its lines, lines filled from a list, and a
 * record above with more below it than one press looks at.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { placeButtons } from '../helpers/as-saved.js';
import { chromium } from '@playwright/test';

import {
  RecordFollowsRefusal,
  RecordFollowsReview,
} from '../../packages/runtime/src/record-follows.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  followButtons,
  followsRelease,
  followTypes,
  generate,
  id,
  LINE,
  lineFollower,
  NS,
  testFollower,
  type Json,
} from '../helpers/record-follows-fixture.js';
import { followsWorld } from '../helpers/record-follows-world.js';

const J12 = '2031-06-12';
const text = { label: 'Name', type: 'text', required: true };
const type = (label: string, more: Json[] = []): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [text, ...more],
});
const link = (from: string, label: string, target: string): Json => ({
  kind: 'addLink',
  entity: id('entity', from),
  label,
  target: id('entity', target),
  required: false,
});
const lines = (of: string, label: string): Json => ({
  kind: 'addLineTable',
  entity: id('entity', of),
  label,
  fields: [text, { label: 'Stops on', type: 'date' }],
});
const copied = (from: string, to: string, ...names: readonly string[]) =>
  names.map((name) => ({
    from: id('field', `${from}_${name}`),
    to: id('field', `${to}_${name}`),
  }));

/** A Request makes an order with its lines; an order takes the lines of a
 * standard List. A Repair may belong to a Contract. */
const chain = (): Json[] => [
  type('Contract', [{ label: 'Phone', type: 'text' }]),
  {
    kind: 'declareLifecycle',
    entity: id('entity', 'contract'),
    initial: 'Active',
    states: [{ label: 'Active' }, { label: 'On hold' }],
    transitions: [
      { label: 'Hold', from: 'Active', to: 'On hold' },
      { label: 'Go on', from: 'On hold', to: 'Active' },
    ],
  },
  ...followTypes(),
  link('repair', 'Contract', 'contract'),
  type('Request'),
  lines('request', 'Wish'),
  type('List'),
  lines('list', 'Entry'),
  link('order', 'Request', 'request'),
  link('order', 'List', 'list'),
  {
    kind: 'addField',
    entity: id('entity', 'order'),
    field: { label: 'Count', type: 'decimal', scale: 0 },
  },
  ...followButtons(),
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make order',
    source: id('entity', 'request'),
    target: {
      kind: 'create',
      entity: id('entity', 'order'),
      backLink: id('relation', 'order_request'),
      header: copied('request', 'order', 'name'),
      lines: {
        from: id('relation', 'request_lines_parent'),
        to: id('relation', `${LINE}_parent`),
        map: copied('request_lines', LINE, 'name', 'stops_on'),
      },
      repeat: 'once',
    },
  },
  {
    kind: 'declareLineFill',
    schemaVersion: 'v6',
    recordType: id('entity', 'order'),
    lines: id('relation', `${LINE}_parent`),
    sourceLink: id('relation', 'order_list'),
    sourceLines: id('relation', 'list_lines_parent'),
    quantity: id('field', 'order_count'),
    map: copied('list_lines', LINE, 'line_number', 'name', 'stops_on').map(
      (one) => ({ ...one, scaled: false }),
    ),
    states: [id('state', 'order_quote')],
  },
  // A line with a date needs its collection, whatever stage its order is in.
  lineFollower({ above: undefined, aboveStages: undefined }),
  testFollower({
    above: id('relation', 'repair_contract'),
    aboveStages: [id('state', 'contract_active')],
  }),
];

test('a record that follows: every door that changes a first record', (t) =>
  followsWorld(
    async (w) => {
      const wish = (request: string, n: number, name: string, stop?: string) =>
        w.add(
          'request_lines',
          { line_number: String(n), name, ...(stop ? { stops_on: stop } : {}) },
          { parent: request },
        );
      const linesOf = async (order: string) =>
        (
          await w.admin.query<{ id: string }>(
            `SELECT record_id::text AS id FROM north_star_module."${w.tableOf(LINE)}" l
              WHERE to_jsonb(l)::text LIKE '%' || $1 || '%' ORDER BY record_id`,
            [order],
          )
        ).rows.map((one) => one.id);
      const plans = async (order: string) => {
        const all = [];
        for (const line of await linesOf(order))
          all.push(...(await w.plan('collection', line)));
        return all;
      };

      await t.test(
        'a button that makes an order with its lines: each line with a date is followed',
        async () => {
          const request = await w.add('request', { name: 'R1' });
          await wish(request.recordId, 1, 'Pump A', J12);
          await wish(request.recordId, 2, 'Pump B');
          await wish(request.recordId, 3, 'Pump C', J12);
          const { revision } = await w.stored('request', request.recordId);
          const input = {
            recordId: request.recordId,
            expectedRevision: revision,
          };
          await assert.rejects(
            w.press(generate('request', 'order'), input, { yes: 'none' }),
            (error) => error instanceof RecordFollowsReview,
          );
          const made = await w.press(generate('request', 'order'), input);
          assert.deepEqual([...made.read].sort(), [
            'Collection for 12 June 2031 is planned (Line “Pump A”).',
            'Collection for 12 June 2031 is planned (Line “Pump C”).',
          ]);
          assert.deepEqual([...made.notes].sort(), [...made.read].sort());
          const { rows } = await w.admin.query<{ id: string }>(
            'SELECT target_record_id::text AS id FROM platform.docgen_raised_records WHERE source_record_id=$1',
            [request.recordId],
          );
          assert.deepEqual(await plans(rows[0]!.id), [
            `planned ${J12}`,
            `planned ${J12}`,
          ]);
        },
      );

      await t.test(
        'lines filled from a list: read before the yes, and done with it',
        async () => {
          const list = await w.add('list', { name: 'Standard' });
          for (const n of [1, 2])
            await w.add(
              'list_lines',
              {
                line_number: String(n),
                name: `Unit ${String(n)}`,
                stops_on: J12,
              },
              { parent: list.recordId },
            );
          const order = await w.add(
            'order',
            { name: 'O-fill', count: '1' },
            { list: list.recordId },
          );
          const operationId = id('operation', 'order_fill_list');
          const fill = (yes: boolean) =>
            w.as('manager', async (view) => {
              const { operationGateway, operationMediation } = w.app.runtime;
              const { input } = await operationGateway.previewLineFill(
                view,
                operationId,
                order.recordId,
              );
              const request = () => ({
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant: operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input,
                ),
              });
              const ui = (read?: string) =>
                operationMediation.issueInvocation(
                  view,
                  'UI',
                  undefined,
                  undefined,
                  read,
                );
              const asked = await operationGateway.previewFollows(
                view,
                request(),
                ui(),
              );
              await operationGateway.invoke(
                view,
                request(),
                ui(yes ? asked?.digest : undefined),
              );
              return asked?.sentences ?? [];
            });
          await assert.rejects(
            fill(false),
            (error) => error instanceof RecordFollowsReview,
          );
          assert.deepEqual(await linesOf(order.recordId), []);
          assert.deepEqual([...(await fill(true))].sort(), [
            'Collection for 12 June 2031 is planned (Line “Unit 1”).',
            'Collection for 12 June 2031 is planned (Line “Unit 2”).',
          ]);
          assert.deepEqual(await plans(order.recordId), [
            `planned ${J12}`,
            `planned ${J12}`,
          ]);
        },
      );

      await t.test(
        'the page of the fill says what follows before its Confirm',
        async () => {
          const list = await w.add('list', { name: 'Clicked' });
          await w.add(
            'list_lines',
            { line_number: '1', name: 'Unit C', stops_on: J12 },
            { parent: list.recordId },
          );
          const order = await w.add(
            'order',
            { name: 'O-click', count: '1' },
            { list: list.recordId },
          );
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
                url: w.app.baseUrl,
              },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const url = new URL('/', w.app.baseUrl);
            url.searchParams.set('surface', id('surface', 'order_detail'));
            url.searchParams.set('record', order.recordId);
            url.searchParams.set(
              `${NS}:parameter.custom_order_get_legal_entity_scope`,
              COMPANY,
            );
            await page.goto(url.href);
            const more = page.locator(
              'summary[aria-label="More record actions"]',
            );
            if (await more.count()) await more.click();
            await page
              .locator('summary', { hasText: 'Custom actions' })
              .click();
            await page.getByRole('button', { name: 'Fill lines' }).click();
            // One link only: it is filled in, and the lines are read.
            await page.getByRole('button', { name: 'Review' }).click();
            assert.match(
              await page.locator('[data-step-follows]').innerText(),
              /Collection for 12 June 2031 is planned \(Line “Unit C”\)\./u,
            );
            assert.deepEqual(await linesOf(order.recordId), []);
            await page.getByRole('button', { name: 'Fill lines' }).click();
            await page.getByText('1 line was added.').waitFor();
            assert.deepEqual(await plans(order.recordId), [`planned ${J12}`]);
          } finally {
            await browser.close();
          }
        },
      );

      await t.test(
        'a record above counts only what matters to this press, and an Edit of it counts nothing',
        async () => {
          const contract = await w.add('contract', { name: 'C1' });
          const of = { contract: contract.recordId };
          const agreed = await w.add(
            'repair',
            { name: 'R-1', promised: J12 },
            of,
          );
          await w.move('repair', agreed.recordId, 'agree');
          // Many more that are no longer in the stage of the rule.
          const columns = (
            await w.admin.query<{ column_name: string }>(
              `SELECT column_name FROM information_schema.columns
                WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER'`,
              [w.tableOf('repair')],
            )
          ).rows.map((one) => `"${one.column_name}"`);
          const estimate = await w.add(
            'repair',
            { name: 'R-2', promised: J12 },
            of,
          );
          const copies = async (from: string) => {
            const client = await w.admin.connect();
            try {
              await client.query('SET session_replication_role = replica');
              await client.query(
                `INSERT INTO north_star_module."${w.tableOf('repair')}" (${columns.join(',')})
                 SELECT ${columns.map((c) => (c === '"record_id"' ? 'gen_random_uuid()' : c)).join(',')}
                   FROM north_star_module."${w.tableOf('repair')}", generate_series(1,101)
                  WHERE record_id=$1`,
                [from],
              );
            } finally {
              await client.query('SET session_replication_role = origin');
              client.release();
            }
          };
          await copies(estimate.recordId);
          await w.edit('contract', contract.recordId, { phone: '555-0100' });
          const held = await w.move('contract', contract.recordId, 'hold');
          assert.deepEqual(held.read, [
            'Test “R-1” for 12 June 2031 is called off (Repair “R-1”).',
          ]);
          assert.deepEqual(await w.plan('test', agreed.recordId), [
            `not_needed ${J12}`,
          ]);
          // More than a hundred that do matter: refused in words, and an Edit
          // that changes nothing for them still goes on.
          await copies(agreed.recordId);
          await assert.rejects(
            w.move('contract', contract.recordId, 'go_on'),
            (error) => {
              assert.ok(error instanceof RecordFollowsRefusal, String(error));
              assert.match(
                error.sentence,
                /^This changes what more than 100 records of the type Repair need/u,
              );
              return true;
            },
          );
          await w.edit('contract', contract.recordId, { phone: '555-0101' });
        },
      );
    },
    'record-follows-doors',
    followsRelease(chain(), placeButtons(['custom_order', 'fillLines'])),
  ));
