// postgres-suite: postgres-916 (estimate 260 s)
/**
 * CHANGE-JOIN-1, slice 4, in a real browser: the five examples of the design,
 * clicked in Customize from the list of changes: a rule ends; a box becomes a
 * must, with an answer for the records that are there; an action asks for one
 * more thing; a box ends with all that later changes put on it, in one press, and
 * comes back with it; a posting rule ends, and says what stays. Each time what
 * the person reads before the yes is looked at, with its numbers, and then what
 * holds. On record types that no code names.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  endedTotalPatches,
  endedTotalRule,
} from '../helpers/posting-rule-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  entity,
  id,
  type Json,
  life,
  type,
} from '../helpers/record-follows-fixture.js';

const ZORBLE = entity('zorble');
const f = (name: string) => id('field', `zorble_${name}`);
const HERE = '/opt/pw-browsers/chromium';
const field = (label: string): Json => ({
  kind: 'addField',
  entity: ZORBLE,
  field: { label, type: 'text' },
});

test(
  'the five examples, clicked from the list of changes',
  { timeout: 1_500_000 },
  (t) =>
    withEphemeralPostgres(
      'live-ends-page',
      async ({ connection: c }) => {
        const options = {
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'live-ends-page',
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
          const publish = async (change: Json): Promise<string> => {
            const draft = await service.draft(change, 'visualBuilder');
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await service.approve(draft.patchId);
            await service.activate(draft.patchId);
            return draft.patchId;
          };
          await publish({
            kind: 'changeSet',
            patches: [
              type('Zorble', []),
              life(
                'zorble',
                [{ label: 'Open' }, { label: 'Closed' }],
                [{ label: 'Close', from: 'Open', to: 'Closed' }],
              ),
            ],
          });
          const note = await publish(field('Note'));
          const rule = await publish(
            literalValidationDraft(
              (await service.targets()).validationTargets!.find(
                ({ entityId }) => entityId === ZORBLE,
              )!,
              {
                fieldId: f('note'),
                check: 'maximumLength',
                limit: '3',
                message: 'A note has at most 3 letters',
              },
            ) as unknown as Json,
          );
          const frame = await publish(field('Frame number'));
          await publish(field('Slip'));
          const posting = await publish({
            kind: 'changeSet',
            patches: [...endedTotalPatches, endedTotalRule()[0]] as Json[],
          });

          const tried = (operation: string, body: Json) =>
            world.invoke(operation, body as never).then(
              ({ outcome }) => String(outcome),
              (error: Error & { cause?: Error }) =>
                `${error.message} ${error.cause?.message ?? ''}`,
            );
          const add = async (name: string, more: Json = {}) =>
            (await world.create('custom_zorble', { name, ...more } as never))
              .recordId;
          const edit = async (
            recordId: string,
            patch: Record<string, string>,
          ) =>
            tried('custom_zorble_update', {
              recordId,
              expectedRevision: (await world.read('custom_zorble', recordId))
                .revision,
              patch: Object.fromEntries(
                Object.entries(patch).map(([key, value]) => [f(key), value]),
              ),
            });
          const create = (values: Record<string, string>) =>
            tried('custom_zorble_create', {
              recordId: crypto.randomUUID(),
              legalEntityId: COMPANY,
              values: Object.fromEntries(
                Object.entries(values).map(([key, value]) => [f(key), value]),
              ),
              relations: {},
            });
          const [one] = [
            await add('One', { note: 'abc', frame_number: 'F-1' }),
            await add('Two'),
            await add('Three'),
          ];

          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          // A go-live takes its time, and the page waits for it.
          page.setDefaultTimeout(240_000);
          const said = async () =>
            (await page.locator('body').innerText()).replace(/\s+/gu, ' ');
          const pressed = async (selector: string) => {
            await page.locator(selector).first().click();
            await page.waitForLoadState('load');
          };
          /** From the list of changes to the page of this one. */
          const open = async (patchId: string) => {
            await page.goto(`${app.baseUrl}/?customize`);
            await page
              .locator(`[data-patch-id="${patchId}"] a`, {
                hasText: 'End or change this',
              })
              .click();
            await page.waitForLoadState('load');
          };
          /** Read, approved and live; what was read, and the change it is. */
          const yes = async () => {
            const read = await said();
            const patchId = await page
              .locator('[data-customize-result="drafted"]')
              .getAttribute('data-patch-id');
            assert.ok(patchId, read);
            await page.getByRole('button', { name: 'Approve' }).click();
            await page.waitForLoadState('load');
            await page.goto(`${app.baseUrl}/?customize`);
            await page
              .locator(`[data-patch-id="${patchId}"]`)
              .getByRole('button', { name: 'Activate' })
              .click();
            await page.waitForLoadState('load');
            await page.goto(`${app.baseUrl}/?customize`);
            await page
              .locator(`[data-patch-id="${patchId}"][data-patch-state="live"]`)
              .waitFor();
            return { read, patchId };
          };

          await t.test('1. a rule ends', async () => {
            assert.match(
              await edit(one, { note: 'much too long' }),
              /at most 3 letters/u,
            );
            await open(rule);
            await pressed('[data-live-press="end"]');
            const { read } = await yes();
            assert.match(
              read,
              /From today nobody checks “A note has at most 3 letters” on Zorble\. Records are saved as they are, and none is changed\./u,
            );
            assert.match(read, /3 records of Zorble are there\. None is/u);
            assert.match(read, /You can take this back/u);
            assert.equal(
              await edit(one, { note: 'much too long' }),
              'succeeded',
            );
          });

          await t.test('2. a box becomes a must', async () => {
            await open(frame);
            // No answer is ticked beforehand, and none is no answer.
            assert.equal(await page.locator('input:checked').count(), 0);
            await page.locator('[data-live-old="newOnly"]').check();
            await pressed('[data-live-press="must"]');
            const { read } = await yes();
            assert.match(read, /stands in another form/u);
            assert.match(
              read,
              /2 records of Zorble have nothing in “Frame number”\./u,
            );
            assert.match(read, /every new “Zorble”.*stay as they are/u);
            assert.match(
              await create({ name: 'New' }),
              /field is missing|“Frame number” must be/u,
            );
            assert.equal(
              await create({ name: 'New', frame_number: 'F-2' }),
              'succeeded',
            );
          });

          await t.test('3. an action asks for one more thing', async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('form', {
              has: page.locator('[name="actionAsking"][value="Close"]'),
            });
            // The outer fieldset also contains Slip. Only the two boxes
            // immediately under its own legend belong to that question.
            const slip = form
              .locator('legend', { hasText: /^Slip$/u })
              .locator('..');
            const boxes = slip.locator('[type="checkbox"]');
            assert.equal(await boxes.count(), 2);
            for (const box of await boxes.all())
              await box.check({ force: true });
            assert.equal(
              await form.locator('[type="checkbox"]:checked').count(),
              2,
            );
            await form
              .getByRole('button', { name: 'Review what it asks for' })
              .click({ force: true });
            await page.waitForLoadState('load');
            const { read } = await yes();
            assert.match(read, /From today “Close” on Zorble asks for “Slip”/u);
            assert.match(read, /Access change: whoever may do “Close” writes/u);
          });

          await t.test('4. a box ends, with what stands on it', async () => {
            // A later rule about it, which would stop it.
            await publish(
              literalValidationDraft(
                (await service.targets()).validationTargets!.find(
                  ({ entityId }) => entityId === ZORBLE,
                )!,
                {
                  fieldId: f('note'),
                  check: 'maximumLength',
                  limit: '40',
                  message: 'A note is short',
                },
              ) as unknown as Json,
            );
            await open(note);
            await pressed('[data-live-press="end"]');
            const { read, patchId } = await yes();
            assert.match(
              read,
              /“Note” is not shown any more on Zorble\. What is saved in it is kept/u,
            );
            assert.match(
              read,
              /1 record of Zorble has something in “Note”\. It is kept\./u,
            );
            assert.match(read, /With it go: .*All of it, or nothing\./u);
            assert.notEqual(await edit(one, { note: 'x' }), 'succeeded');
            // One press back: the box, what was saved, and the rule.
            await open(patchId);
            await pressed('[data-live-press="end"]');
            const back = await yes();
            assert.match(back.read, /is there again, as it was when it ended/u);
            assert.equal(
              (await world.read('custom_zorble', one)).values[f('note')],
              'much too long',
            );
            assert.match(
              await edit(one, { note: 'n'.repeat(41) }),
              /A note is short/u,
            );
          });

          await t.test('5. a posting rule ends', async () => {
            await open(posting);
            await pressed(
              `[data-live-part="${String(endedTotalPatches.length)}"] [data-live-press="end"]`,
            );
            const { read, patchId } = await yes();
            assert.match(
              read,
              /stops posting new entries today\. Existing entries stay in the books\. You can still use “.+” to reverse an individual entry\./u,
            );
            assert.match(
              read,
              /You cannot bring this posting rule back by undoing this change/u,
            );
            assert.doesNotMatch(read, /You can take this back/u);
            await open(patchId);
            await pressed('[data-live-press="end"]');
            assert.match(await said(), /holds money, stock or a signature/u);
            assert.equal(
              await page.locator('[data-customize-result="drafted"]').count(),
              0,
            );
          });

          await t.test(
            'a change that is not live has nothing to end',
            async () => {
              await page.goto(`${app.baseUrl}/?customize&liveChange=none`);
              assert.match(await said(), /nothing of it to end/u);
            },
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
