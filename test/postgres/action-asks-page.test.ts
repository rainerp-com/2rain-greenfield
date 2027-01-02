// postgres-suite: postgres-876 (estimate 210 s)
/**
 * CHANGE-ACT in a real browser: the page of an action that asks shows a box for
 * each thing it asks for, marks what has to be filled in, and says under the box
 * that it is empty. A form that was open when another design went live keeps what
 * the person typed and shows the new box. Two people on one record, one with the
 * old form and one with the new. On record types that no code names.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  entity,
  id,
  type Json,
  life,
  link,
  type,
} from '../helpers/record-follows-fixture.js';

const ZORBLE = entity('zorble');
const f = (name: string) => id('field', `zorble_${name}`);
const KEEPER = id('relation', 'zorble_keeper');
const HERE = '/opt/pw-browsers/chromium';
const asking = (asks: string[], mustFill: string[]): Json => ({
  kind: 'extendLifecycle',
  entity: ZORBLE,
  states: [],
  transitions: [],
  asking: [{ action: 'Close', asks, mustFill }],
});

test(
  'the page of an action asks for each thing, also in a form that was open at the go-live',
  { timeout: 1_200_000 },
  () =>
    withEphemeralPostgres(
      'action-asks-page',
      async ({ connection: c }) => {
        const options = {
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'action-asks-page',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const { service, close } = await openCustomizeService(options);
        const browser = await chromium.launch(
          existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : existsSync(HERE)
              ? { executablePath: HERE }
              : {},
        );
        try {
          const world = worldOver(app.runtime, String(c.database));
          const publish = async (change: Json) => {
            const draft = await service.draft(change, 'visualBuilder');
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await service.approve(draft.patchId);
            await service.activate(draft.patchId);
          };
          await publish({
            kind: 'changeSet',
            patches: [
              type('Quib', []),
              type('Zorble', [
                { label: 'Note', type: 'text' },
                { label: 'Count', type: 'number' },
                { label: 'Weight', type: 'decimal', scale: 2 },
                { label: 'Story', type: 'longText' },
                { label: 'Slip', type: 'text' },
              ]),
              link('zorble', 'Keeper', 'quib'),
              {
                kind: 'addDateTimeField',
                schemaVersion: 'northstar.date-time-field/v1',
                target: { kind: 'tenantRecordType', recordTypeId: ZORBLE },
                fieldId: f('moment'),
                label: 'Moment',
                required: false,
                zoneSource: { kind: 'perRecordIana', version: 'v1' },
              },
              life(
                'zorble',
                [{ label: 'Open' }, { label: 'Closed' }],
                [{ label: 'Close', from: 'Open', to: 'Closed' }],
              ),
            ],
          });
          await publish({
            kind: 'declareLinkLater',
            entity: ZORBLE,
            links: [KEEPER],
            change: 'yes',
          });
          const old = [
            f('note'),
            f('count'),
            f('weight'),
            f('story'),
            f('moment'),
            KEEPER,
          ];
          await publish(asking(old, [f('count'), f('moment'), KEEPER]));

          const zorble = async (name: string) =>
            (await world.create('custom_zorble', { name })).recordId;
          await world.create('custom_quib', { name: 'Ada' });
          const { recordId: bo } = await world.create('custom_quib', {
            name: 'Bo',
          });
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const said = async (page: Page) =>
            (await page.locator('body').innerText()).replace(/\s+/gu, ' ');
          /** The form of “Close” on this record, in a window of its own. */
          const opened = async (recordId: string) => {
            const page = await context.newPage();
            page.setDefaultTimeout(30_000);
            await page.goto(
              `${app.baseUrl}/?surface=${NS}:surface.custom_zorble_detail&record=${recordId}&${NS}:parameter.custom_zorble_get_legal_entity_scope=${COMPANY}`,
            );
            await page
              .locator('summary[aria-label="More record actions"]')
              .click();
            await page
              .getByRole('button', { name: 'Close', exact: true })
              .first()
              .click();
            await page.locator('[data-move-questions]').waitFor();
            return page;
          };
          const box = (page: Page, of: string) =>
            page.locator(`[name="value:${of}"]`);
          const go = async (page: Page) => {
            await page.getByRole('button', { name: /^Review/u }).click();
            await page.waitForLoadState('load');
          };
          /** The page says what will happen; the yes is a second press. */
          const yes = async (page: Page) => {
            await page.getByRole('button', { name: /^Confirm/u }).click();
            await page.waitForLoadState('load');
          };
          const valuesOf = async (recordId: string) =>
            (await world.read('custom_zorble', recordId)).values;

          const one = await zorble('One');
          const first = await opened(one);
          assert.match(await said(first), /\* Required/u);
          for (const of of old)
            assert.equal(await box(first, of).count(), 1, of);
          assert.equal(await box(first, f('slip')).count(), 0);
          await box(first, f('note')).fill('typed here');
          await go(first);
          // Nothing happened, and each empty box says it; what was typed stays.
          for (const label of ['Count', 'Moment', 'Keeper'])
            assert.match(
              await said(first),
              new RegExp(`“${label}” has to be filled in`, 'u'),
            );
          assert.doesNotMatch(await said(first), /“Weight” has to/u);
          assert.equal(await box(first, f('note')).inputValue(), 'typed here');
          await box(first, f('count')).fill('7');
          await box(first, f('weight')).fill('2.50');
          await box(first, f('story')).fill('two\nlines');
          await box(first, f('moment')).fill('2026-12-30T10:15');
          await box(first, KEEPER).selectOption({ label: 'Bo' });
          await go(first);
          await yes(first);
          const now = await valuesOf(one);
          assert.ok(JSON.stringify(now).includes('_closed'), await said(first));
          assert.equal(now[f('note')], 'typed here');
          assert.equal(now[f('count')], '7');
          assert.equal(Number(now[f('weight')]), 2.5);
          assert.match(String(now[f('story')]), /two\s+lines/u);
          assert.match(JSON.stringify(now[f('moment')]), /2026-12-30T10:15/u);

          // Open while another design goes live, on two records.
          const [mine, shared] = [await zorble('Mine'), await zorble('Shared')];
          const [open, late] = [await opened(mine), await opened(shared)];
          for (const page of [open, late]) {
            await box(page, f('note')).fill('typed before');
            await box(page, f('count')).fill('3');
            await box(page, f('moment')).fill('2026-12-31T08:00');
            await box(page, KEEPER).selectOption({ label: 'Bo' });
          }
          await publish(
            asking(
              [...old, f('slip')],
              [f('count'), f('moment'), KEEPER, f('slip')],
            ),
          );
          await go(open);
          assert.match(await said(open), /“Slip” has to be filled in/u);
          assert.equal(await box(open, f('note')).inputValue(), 'typed before');
          assert.equal(await box(open, f('count')).inputValue(), '3');
          assert.equal(
            await box(open, f('moment')).inputValue(),
            '2026-12-31T08:00',
          );
          assert.equal(await box(open, KEEPER).inputValue(), bo);
          assert.equal(
            (await world.read('custom_zorble', mine)).revision,
            1,
            'a form without the new box went through',
          );
          await box(open, f('slip')).fill('S-1');
          await go(open);
          await yes(open);
          const done = await valuesOf(mine);
          assert.equal(done[f('slip')], 'S-1', await said(open));
          assert.equal(done[f('note')], 'typed before');

          // Somebody with the new form was first on the shared one.
          const fresh = await opened(shared);
          await box(fresh, f('count')).fill('9');
          await box(fresh, f('moment')).fill('2026-12-31T09:00');
          await box(fresh, KEEPER).selectOption({ label: 'Ada' });
          await box(fresh, f('slip')).fill('S-2');
          await go(fresh);
          await yes(fresh);
          assert.equal((await valuesOf(shared))[f('count')], '9');
          const { revision } = await world.read('custom_zorble', shared);
          await go(late);
          if (await box(late, f('slip')).count()) {
            await box(late, f('slip')).fill('S-3');
            await go(late);
          }
          if (await late.getByRole('button', { name: /^Confirm/u }).count())
            await yes(late);
          assert.equal(
            (await world.read('custom_zorble', shared)).revision,
            revision,
          );
          assert.equal((await valuesOf(shared))[f('count')], '9');
          assert.match(
            await said(late),
            /Close: done already .* your own press did nothing\./u,
          );
        } finally {
          await browser.close();
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
