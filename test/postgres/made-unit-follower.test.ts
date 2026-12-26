// postgres-suite: postgres-596 (estimate 220 s)
/**
 * MADE-UNIT-1 beside RECORD-FOLLOWS-1, clicked in a real browser: the record
 * made of a finished piece has a record that follows it (a first check on the
 * day it was made). One press makes both, once, after the person read both; the
 * undo waits for the check by name and then takes the unit.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { FINISHED, finishSteps, UNDONE } from '../helpers/finish-world.js';
import { UNIT, unitsDesign, unitsSteps } from '../helpers/made-unit-world.js';
import {
  changed,
  entity,
  field,
  ns,
  relation,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const CHECK = 'custom_check';
const EVEN = [{ difference: '0', first: null }];
const design = (): Json =>
  [
    {
      kind: 'addRecordType',
      label: 'Check',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Day', type: 'date' },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(CHECK),
      label: 'Unit',
      target: entity(UNIT),
      required: false,
    },
    {
      kind: 'declareLifecycle',
      entity: entity(CHECK),
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Not needed' }],
      transitions: [
        {
          label: 'Call off',
          from: 'Planned',
          to: 'Not needed',
          cancels: true,
        },
      ],
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Plan check',
      source: entity(UNIT),
      target: {
        kind: 'create',
        entity: entity(CHECK),
        backLink: relation(`${CHECK}_unit`),
        header: [
          { from: field(`${UNIT}_name`), to: field(`${CHECK}_name`) },
          { from: field(`${UNIT}_made_on`), to: field(`${CHECK}_day`) },
        ],
        repeat: 'once',
      },
    },
    {
      kind: 'declareFollower',
      entity: entity(UNIT),
      madeBy: `${ns}operation.${UNIT}_check_generate`,
      dateFrom: field(`${UNIT}_made_on`),
      dateTo: field(`${CHECK}_day`),
      follows: [`${ns}state.${CHECK}_planned`],
      callOff: [`${ns}operation.${CHECK}_action_call_off`],
    },
  ].reduce<Json>((release, patch) => changed(release, patch), unitsDesign());

test(
  'MADE-UNIT-1: a made record and the one that follows it',
  { timeout: 1_500_000 },
  () =>
    withEphemeralPostgres(
      'made-unit-follower',
      async ({ connection, pool }) => {
        const w = await unitsSteps(
          await finishSteps(
            await partForRecordService(
              design(),
              undefined,
              'made-unit-follower',
              connection,
              pool,
            ),
            pool,
          ),
          pool,
        );
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const context = await browser.newContext();
          await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(150_000);
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          const press = async (name: string) => {
            for (const menu of await page
              .locator(
                'details.composition-record-actions:not([open]) > summary',
              )
              .all())
              await menu.click();
            await page
              .locator('main button, main a')
              .filter({
                visible: true,
                hasText: new RegExp(`^\\s*${name}\\s*$`, 'u'),
              })
              .first()
              .click()
              .catch(async () =>
                assert.fail(`no ${name}: ${(await said()).slice(0, 1500)}`),
              );
            await page.waitForLoadState('load');
            return said();
          };
          const open = (type: string, id: string) =>
            page.goto(
              `${w.origin}/?surface=${encodeURIComponent(`${ns}surface.${type}_detail`)}&record=${id}&${encodeURIComponent(`${ns}parameter.${type}_get_legal_entity_scope`)}=${COMPANY}`,
            );
          const checks = async () =>
            (await w.world.list(`${ns}query.${CHECK}_list`)).map(
              ({ recordId, values }) => ({
                recordId,
                name: values[field(`${CHECK}_name`)],
                day: values[field(`${CHECK}_day`)],
              }),
            );

          const cart = await w.byUnit('CART');
          const order = await w.job('Order', cart, '1');
          const finish = await w.piece(order, cart, 'SN-1');
          await open(FINISHED, finish);
          await press('Put into stock');
          // Nothing is done before the person read the second record too.
          const asked = await press('Confirm Put into stock');
          assert.match(
            asked,
            /Nothing is saved yet\. This also changes records that follow: .*Check/u,
          );
          assert.deepEqual(await w.names(), []);
          assert.deepEqual(await checks(), []);
          assert.deepEqual(await w.held(cart), ['0', '0.00']);
          await press('Confirm Put into stock');
          assert.deepEqual(await w.names(), ['SN-1'], await said());
          assert.deepEqual(await w.held(cart), ['1', '80.00']);
          const [unit] = await w.units();
          const [check, ...more] = await checks();
          assert.deepEqual(more, []);
          assert.deepEqual(
            [check!.name, check!.day],
            ['SN-1', unit!.made],
            'the check follows the day the unit was made',
          );
          await assert.rejects(w.putIn(finish));
          assert.equal((await checks()).length, 1);

          // The undo names what follows, and nothing moves until it is gone.
          const undo = await w.undone(finish, '1');
          await open(UNDONE, undo);
          assert.match(
            await press('Take out of stock again'),
            /Equipment “SN-1” was made of this piece, and Check “SN-1” still names it\. Archive that one first/u,
          );
          assert.deepEqual(await w.held(cart), ['1', '80.00']);
          await w.archive(CHECK, check!.recordId);
          await open(UNDONE, undo);
          await press('Take out of stock again');
          await press('Confirm Take out of stock again');
          assert.deepEqual(await w.names(), [], await said());
          assert.deepEqual(await checks(), []);
          assert.deepEqual(await w.held(cart), ['0', '0.00']);
          assert.deepEqual(await w.reconciled(), EVEN);
        } finally {
          await browser.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
