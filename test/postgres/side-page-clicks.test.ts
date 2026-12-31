// postgres-suite: postgres-888 (estimate 420 s)
/**
 * CHAT-BLOCK-1, slice 5, in Chromium: a company arranges the panel at the
 * right, on a type and with an engine that no line of the program names
 * (`live-parts-fixture.ts`). Two roles have two panels, one with a list of the
 * company above the talk; a second company has its own list and its own talks.
 * It is changed by hand while somebody writes in it, and by talking. A live talk
 * on a page of the company outlives a press on a list beside it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { chromium, type Locator, type Page } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  AI_CHATS_SOURCE,
  AI_TALK_SOURCE,
  AI_TASKS_SOURCE,
} from '../../packages/canonical-model/src/ai-chats-source.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import type { ModelAdapter } from '../../packages/operations-agent/src/index.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver, type DemoActor } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  ERRANDS,
  LOGBOOK,
  logged,
  MOORINGS,
  PUMPS,
} from '../helpers/live-parts-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const N = 'northstar.app:';
const LIST = `list ${N}surface.${MOORINGS}_list`;
const CARD = `card ${N}surface.${MOORINGS}_list`;
const TALK = `known ${AI_TALK_SOURCE} as talk`;
const CHATS = `known ${AI_CHATS_SOURCE} as standing`;
const TASKS = `known ${AI_TASKS_SOURCE} as ticks`;
const PUMP = `known ${PUMPS} as standing`;
const DESK = `${N}page.custom_desk`;
const QUAY = `${N}page.custom_quay`;

const echo: ModelAdapter = {
  modelId: 'made-up',
  next({ conversation, onText, signal }) {
    const last = conversation.findLast(({ role }) => role === 'user')!;
    const heard = (last.role === 'user' ? last.text : '')
      .split('\n\nContext (JSON)')[0]!
      .split('\n\n')
      .at(-1)!;
    told.push(JSON.stringify(conversation));
    if (heard.startsWith('Never ending'))
      return new Promise((_, stopped) => {
        onText?.('I am at it');
        signal?.addEventListener('abort', () => stopped(new Error('stopped')));
      });
    if (heard.startsWith('Archive ')) {
      const since = conversation.slice(
        conversation.findLastIndex(({ role }) => role === 'user'),
      );
      const done = since.filter(({ role }) => role === 'tool').length;
      const call = [
        {
          name: 'erp_query',
          input: { queryId: `${MOORINGS}_list`, arguments: {} },
        },
        {
          name: 'erp_plan',
          input: {
            intents: [
              {
                operationId: `${MOORINGS}_archive`,
                target: heard.split(' ')[1]!,
              },
            ],
          },
        },
      ][done];
      if (call)
        return Promise.resolve({
          text: '',
          toolCalls: [{ ...call, id: randomUUID() }],
          stop: 'tools' as const,
          usage: {
            inputTokens: 0,
            outputTokens: 0,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
          },
        });
    }
    onText?.(`Heard: ${heard}`);
    return Promise.resolve({
      text: `Heard: ${heard}`,
      toolCalls: [],
      stop: 'end' as const,
      usage: {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
    });
  },
};
/** What the made-up model was given. */
const told: string[] = [];

const role = (roleKey: string, label: string) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: [`${N}permission.${MOORINGS}_read`],
  },
});
/** Both moorings of the first company; no order is promised. */
const BOTH = /(?=[\s\S]*North 4)[\s\S]*South 1/u;
const chain = [
  {
    kind: 'addRecordType',
    label: 'Moorings',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  role('harbour', 'Harbour'),
  role('office', 'Office'),
  role('yard', 'Yard'),
  {
    kind: 'declareFirstPage',
    title: 'Quay side',
    roles: ['harbour'],
    menu: 'side',
    parts: [LIST, TALK, CHATS, TASKS, PUMP],
  },
  {
    kind: 'declareFirstPage',
    title: 'Desk',
    roles: ['office'],
    menu: 'side',
    parts: [CARD, TALK],
  },
  {
    kind: 'declareFirstPage',
    title: 'All hands',
    roles: ['yard'],
    menu: 'side',
    parts: [
      PUMP,
      `known ${LOGBOOK} as talk`,
      TALK,
      `known ${ERRANDS} as ticks`,
    ],
  },
  {
    kind: 'declareFirstPage',
    title: 'Quay',
    roles: ['harbour', 'office'],
    menu: 'top',
    texts: ['Tie up twice.'],
    parts: ['text 1', LIST, TALK, CARD],
  },
] as unknown as CustomizationPatch[];

test(
  'a company arranges the panel at the right: by role, by company, by hand and by talking',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'side-page',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        let answer: Record<string, unknown> = {};
        let turn = 0;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(chain),
          databaseUrl,
          port: 0,
          tenantSlug: 'side-page',
          assistantModel: () => Promise.resolve(echo),
          draftingProvider: () =>
            Promise.resolve({
              modelId: 'scripted',
              next: () => {
                turn += 1;
                const id = `c${String(turn)}`;
                return Promise.resolve({
                  text: '',
                  toolCalls: [
                    turn % 2
                      ? {
                          id,
                          name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                          input: { kinds: ['declareFirstPage'] },
                        }
                      : { id, name: DRAFT_CUSTOMIZATION_TOOL, input: answer },
                  ],
                });
              },
            } as never),
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          ...(existsSync('/opt/pw-browsers/chromium')
            ? { executablePath: '/opt/pw-browsers/chromium' }
            : existsSync('/usr/bin/google-chrome')
              ? { channel: 'chrome' }
              : {}),
        });
        try {
          const { tenantId, environmentId } = app.runtime.identity;
          const who = (actor: DemoActor) =>
            app.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              (view) =>
                Promise.resolve(
                  trustedContextForRequestRuntimeView(view).principalId,
                ),
            );
          const made = async (local: string, input: object) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${local}_create`, {
              recordId,
              relations: {},
              ...input,
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
          };
          const second = await made('legal_entity', {
            values: {
              [`${N}field.legal_entity_name`]: 'Second company',
              [`${N}field.legal_entity_code`]: 'SIDB',
              [`${N}field.legal_entity_is_default`]: false,
              [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
            },
          });
          const roleIds = new Map<string, string>();
          for (const key of ['harbour', 'office', 'yard']) {
            const id = randomUUID();
            roleIds.set(key, id);
            await pool.query(
              `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
               VALUES ($1,$2,$3::uuid,'staff-business:' || $4 || ':' || $3::text)`,
              [tenantId, environmentId, id, key],
            );
          }
          // Ana is of the harbour in both; Ben of the office here, and of the
          // harbour in the second company.
          for (const [actor, key, company] of [
            ['manager', 'harbour', null],
            ['buyer', 'office', COMPANY],
            ['buyer', 'harbour', second],
          ] as const)
            await pool.query(
              `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)`,
              [
                tenantId,
                environmentId,
                await who(actor),
                roleIds.get(key),
                company,
              ],
            );
          const mooring = (name: string, legalEntityId: string = COMPANY) =>
            made(MOORINGS, {
              legalEntityId,
              values: { [`${N}field.${MOORINGS}_name`]: name },
            });
          const north = await mooring('North 4');
          await mooring('South 1');
          const abroad = await mooring('Abroad 9', second);

          const faults: string[] = [];
          const as = async (actor: DemoActor) => {
            const context = await browser.newContext({
              viewport: { width: 1440, height: 900 },
              // Pictures are for a person to look at.
              ...(process.env.LOOK_EVIDENCE_OUT && { deviceScaleFactor: 2 }),
            });
            await context.addCookies([
              { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.on('pageerror', (error) => faults.push(error.message));
            page.setDefaultTimeout(20_000);
            return page;
          };
          const [hers, his] = [await as('manager'), await as('buyer')];
          const shoot = async (page: Page, name: string, fullPage = false) => {
            const out = process.env.LOOK_EVIDENCE_OUT;
            if (!out) return;
            mkdirSync(out, { recursive: true });
            await page.screenshot({
              path: join(out, `${name}.png`),
              fullPage,
            });
          };
          const open = (page: Page, id: string, company: string = COMPANY) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.${MOORINGS}_detail&record=${id}&${N}parameter.${MOORINGS}_get_legal_entity_scope=${company}`,
            );
          const side = (page: Page) => page.locator('[data-side-place]');
          const button = (page: Page) => page.locator('[data-side-toggle]');
          const has = async (one: Locator, words: RegExp) => {
            const until = Date.now() + 20_000;
            for (;;) {
              const seen = await one.first().innerText();
              if (words.test(seen)) return;
              if (Date.now() > until)
                assert.fail(`no ${String(words)}: ${seen}`);
              await new Promise((done) => setTimeout(done, 100));
            }
          };
          const say = async (page: Page, where: Locator, words: string) => {
            await where.getByLabel('Ask the assistant').fill(words);
            await where.getByRole('button', { name: 'Send' }).click();
          };
          const publish = async () => {
            await hers.waitForLoadState('load', { timeout: 180_000 });
            for (const step of ['Approve', 'Activate now'] as const) {
              await hers
                .getByRole('button', { name: step, exact: true })
                .first()
                .click({ timeout: 180_000 })
                .catch(async () => {
                  assert.fail(
                    `no ${step}: ${(await hers.locator('main').innerText()).slice(0, 1500)}`,
                  );
                });
              await hers.waitForLoadState('load', { timeout: 180_000 });
            }
            // The page before it counts as loaded too: the next person looks
            // only once this one says that it is live.
            await hers
              .getByText('The change is live')
              .first()
              .waitFor({ timeout: 180_000 });
          };
          const formOf = async (label: RegExp) => {
            await hers.goto(`${app.baseUrl}/?customize`);
            const form = hers.locator('form', {
              has: hers.locator(
                'input[name="changeKind"][value="declareFirstPage"]',
              ),
            });
            const offers = await form
              .locator('select[name="offer"] option')
              .evaluateAll((all) =>
                all.map((one) => [
                  one.textContent,
                  (one as HTMLOptionElement).value,
                ]),
              );
            const found = offers.find(([text]) => label.test(text!));
            assert.ok(found, offers.map(([text]) => text).join(' | '));
            await form.locator('select[name="offer"]').selectOption(found[1]!);
            await form.getByRole('button', { name: 'Continue' }).click();
            await hers.waitForLoadState('load');
          };

          await t.test(
            'a list of the company stands above the talk, on any page, and the talk works',
            async () => {
              await open(hers, north);
              assert.equal(await button(hers).innerText(), 'Quay side');
              await button(hers).click();
              await has(side(hers), BOTH);
              assert.doesNotMatch(await side(hers).innerText(), /Abroad 9/u);
              await say(hers, side(hers), 'Is the crane free?');
              await has(side(hers), /Heard: Is the crane free\?/u);
              const y = async (one: Locator) => (await one.boundingBox())!.y;
              const [list, talk, pumps] = [
                await y(side(hers).getByText('North 4')),
                await y(side(hers).locator('[data-live-part=talk]')),
                await y(side(hers).getByText('North pump')),
              ];
              assert.ok(list < talk && talk < pumps, 'not in the order given');
              // Its chats and tasks are where they always are.
              await side(hers).getByRole('button', { name: 'Tasks' }).click();
              await side(hers).getByLabel('New task').waitFor();
              await side(hers).getByRole('button', { name: 'Tasks' }).click();
              await shoot(hers, 'panel-harbour-1440');
            },
          );

          await t.test(
            'another role has another panel, and in the second company its own',
            async () => {
              await open(his, north);
              assert.equal(await button(his).innerText(), 'Desk');
              await button(his).click();
              await has(side(his), /Moorings[\s\S]*2/u);
              assert.doesNotMatch(
                await side(his).innerText(),
                /crane|South 1/u,
              );
              await shoot(his, 'panel-office-1440');
              // There he is of the harbour: that role's panel, that company's
              // moorings, and none of the talks of here.
              await open(his, abroad, second);
              assert.equal(await button(his).innerText(), 'Quay side');
              await has(side(his), /Abroad 9/u);
              assert.doesNotMatch(
                await side(his).innerText(),
                /North 4|crane/u,
              );
              await open(hers, abroad, second);
              await has(side(hers), /Abroad 9/u);
              assert.doesNotMatch(
                await side(hers).innerText(),
                /North 4|crane/u,
              );
              // What the panel asks for is asked with his rights, by hand too.
              const asked = await his.evaluate(
                async ([page, search]) => {
                  const got = await fetch(
                    `/?side=${encodeURIComponent(page)}&at=${encodeURIComponent(search)}`,
                  );
                  return [got.status, await got.text()] as const;
                },
                [
                  `${N}page.custom_quay_side`,
                  `?surface=${N}surface.${MOORINGS}_detail&record=${north}&${N}parameter.${MOORINGS}_get_legal_entity_scope=${COMPANY}`,
                ] as const,
              );
              assert.equal(asked[0], 404);
              assert.doesNotMatch(asked[1], /North 4/u);
            },
          );

          const quay = (page: Page) =>
            page.goto(
              `${app.baseUrl}/?own=${encodeURIComponent(QUAY)}&company=${COMPANY}`,
            );
          await t.test(
            'on a page of the company: words not sent and a running answer outlive a press on a list, and an exchange of all parts',
            async () => {
              await quay(hers);
              await hers.locator('[data-own-ready]').waitFor();
              if (await side(hers).isVisible())
                await side(hers)
                  .getByRole('button', { name: 'Close the panel' })
                  .click();
              const talk = hers.locator(
                '[data-own-page] [data-live-holder=talk]',
              );
              await talk.getByRole('button', { name: 'New chat' }).click();
              await say(hers, talk, 'Never ending work');
              await has(talk, /I am at it/u);
              const box = talk.getByLabel('Ask the assistant');
              await box.fill('Half a sentence');
              await box.evaluate((one) => {
                (one as HTMLTextAreaElement & { same?: true }).same = true;
              });
              const same = () =>
                box.evaluate(
                  (one) =>
                    (one as HTMLTextAreaElement & { same?: true }).same ===
                    true,
                );
              let watches = 0;
              hers.on('request', (request) => {
                if (request.url().includes('?assistant=watch')) watches += 1;
              });
              const list = hers.locator('[data-own-list]').first();
              await list.locator('input[type=search]').fill('South');
              await list.locator('input[type=search]').press('Enter');
              await list.locator('.own-narrowed').waitFor();
              assert.equal(await list.getByText('North 4').count(), 0);
              assert.equal(await box.inputValue(), 'Half a sentence');
              assert.ok(await same(), 'the talk was drawn anew');
              await has(talk, /I am at it/u);
              assert.ok(
                await talk.getByRole('button', { name: 'Stop' }).isVisible(),
              );
              assert.equal(watches, 0, 'its connection began again');

              // The next reading has one part less: the whole block is new.
              const without = async (holds: string) => {
                await hers.route(
                  (url) => url.searchParams.has('own'),
                  async (route) => {
                    const got = await route.fetch();
                    const html = await got.text();
                    await route.fulfill({
                      response: got,
                      body: await hers.evaluate(
                        ([text, mark]) => {
                          const doc = new DOMParser().parseFromString(
                            text,
                            'text/html',
                          );
                          [
                            ...doc.querySelectorAll(
                              '[data-own-parts] [data-own-place]',
                            ),
                          ]
                            .find((one) => one.matches(mark))!
                            .remove();
                          return `<!doctype html>${doc.documentElement.outerHTML}`;
                        },
                        [html, holds] as const,
                      ),
                    });
                  },
                );
              };
              await box.focus();
              await without('.own-words');
              await hers.evaluate(() =>
                document.dispatchEvent(new Event('northstar-changed')),
              );
              await hers
                .locator('[data-own-parts] .own-words')
                .waitFor({ state: 'detached' });
              assert.ok(await same(), 'the talk was drawn anew');
              assert.equal(await box.inputValue(), 'Half a sentence');
              assert.ok(
                await box.evaluate((one) => one === document.activeElement),
                'the keyboard was taken from it',
              );
              assert.equal(watches, 0);
              await hers.unrouteAll({ behavior: 'wait' });

              // A part that is gone asks no more, and one that comes begins.
              await without('.panel:has([data-live-holder=talk])');
              await hers.evaluate(() =>
                document.dispatchEvent(new Event('northstar-changed')),
              );
              await talk.waitFor({ state: 'detached' });
              await hers.unrouteAll({ behavior: 'wait' });
              let asked = 0;
              hers.on('request', (request) => {
                if (/\?assistant=(?:watch|list)/u.test(request.url()))
                  asked += 1;
              });
              await hers.waitForTimeout(3_500);
              // The panel is shut: it asks once in fifteen seconds at most.
              assert.ok(asked <= 1, `${String(asked)} askings of a part gone`);
              await hers.evaluate(() =>
                document.dispatchEvent(new Event('northstar-changed')),
              );
              await has(talk, /Never ending work[\s\S]*I am at it/u);
              assert.equal(await box.inputValue(), 'Half a sentence');
              await box.fill('');
              await talk.getByRole('button', { name: 'Stop' }).click();
              await talk
                .getByRole('button', { name: 'Stop' })
                .waitFor({ state: 'hidden' });
            },
          );

          await t.test(
            'the AI knows the page of the company the person is on, and the record beside it',
            async () => {
              await quay(hers);
              await hers.locator('[data-own-ready]').waitFor();
              const talk = hers.locator(
                '[data-own-page] [data-live-holder=talk]',
              );
              await talk.getByRole('button', { name: 'New chat' }).click();
              await say(hers, talk, 'Where am I?');
              await has(talk, /Heard: Where am I\?/u);
              assert.match(
                told.at(-1)!,
                /a page of the company's own\. Its name: \\*"Quay\\*"/u,
              );
              await hers
                .locator('[data-own-list]')
                .getByRole('link', { name: 'North 4' })
                .first()
                .click();
              await hers
                .frameLocator('[data-own-frame-place] iframe')
                .getByRole('heading', { name: /North 4/u })
                .first()
                .waitFor();
              await say(hers, talk, 'And this one?');
              await has(talk, /Heard: And this one\?/u);
              assert.ok(told.at(-1)!.includes(north), 'not the record beside');
            },
          );

          await t.test(
            'the chat on the screen is sent as followed, only while somebody can see it; a card shows every reason',
            async () => {
              const follows: unknown[] = [];
              const page = await as('manager');
              page.on('request', (request) => {
                if (request.url().endsWith('?assistant=list'))
                  follows.push(
                    (request.postDataJSON() as { follows?: unknown }).follows,
                  );
              });
              await open(page, north);
              await button(page).click();
              await side(page)
                .getByRole('button', { name: 'New chat' })
                .click();
              await say(page, side(page), 'Follow me');
              await has(side(page), /Heard: Follow me/u);
              const id = await page.evaluate(() =>
                sessionStorage.getItem('live-assistant-chat'),
              );
              const next = async () => {
                follows.length = 0;
                const until = Date.now() + 20_000;
                while (!follows.length && Date.now() < until)
                  await page.waitForTimeout(100);
                return follows[0];
              };
              assert.ok(id);
              assert.equal(await next(), id);
              // The page goes out of sight: nothing is asked, so nobody is there.
              const sight = (hidden: boolean) =>
                page.evaluate(
                  `Object.defineProperty(document, 'hidden', { configurable: true, value: ${String(hidden)} });
                   document.dispatchEvent(new Event('visibilitychange'));`,
                );
              await sight(true);
              follows.length = 0;
              await page.waitForTimeout(3_500);
              assert.deepEqual(follows, []);
              await sight(false);
              assert.equal(await next(), id);
              // Shut away it is not looked at.
              await side(page)
                .getByRole('button', { name: 'Close the panel' })
                .click();
              assert.equal(await next(), undefined);

              const reasons = [
                'A limit of this company asks first.',
                'Together the barrel orders of this chat are 6,200.00 CAD.',
              ];
              await page.route(
                (url) => url.searchParams.get('assistant') === 'watch',
                (route) =>
                  route.fulfill({
                    contentType: 'application/x-ndjson',
                    body: [
                      { type: 'again' },
                      {
                        type: 'entry',
                        entry: {
                          type: 'plan',
                          planId: 'p1',
                          digest: 'd1',
                          reasons,
                          steps: [{ text: 'Place order BO-1' }],
                        },
                      },
                      {
                        type: 'state',
                        group: 'needsYou',
                        says: 'Needs your yes',
                        now: 'needsYou',
                        rests: true,
                        step: null,
                        pending: { planId: 'p1' },
                        did: null,
                        leadId: null,
                        lastAt: 0,
                      },
                    ]
                      .map((one) => `${JSON.stringify(one)}\n`)
                      .join(''),
                  }),
              );
              await button(page).click();
              const card = side(page).locator('[data-live-plan]');
              for (const reason of reasons)
                await card.getByText(reason, { exact: true }).waitFor();
              await page.context().close();
            },
          );

          await t.test(
            'on a phone it is the whole screen, and it opens, reads and shuts by the keyboard',
            async () => {
              await hers.setViewportSize({ width: 390, height: 844 });
              await open(hers, north);
              if (await side(hers).isVisible())
                await side(hers)
                  .getByRole('button', { name: 'Close the panel' })
                  .click();
              await button(hers).focus();
              await hers.keyboard.press('Enter');
              await has(side(hers), BOTH);
              assert.ok(
                await side(hers)
                  .getByLabel('Ask the assistant')
                  .evaluate((one) => one === document.activeElement),
              );
              const box = (await side(hers).boundingBox())!;
              assert.deepEqual([box.x, box.width], [0, 390]);
              assert.ok(
                await hers.evaluate(
                  () =>
                    document.documentElement.scrollWidth <=
                      document.documentElement.clientWidth &&
                    [
                      ...document.querySelectorAll(
                        '.side-stack, .side-bar, .side-body',
                      ),
                    ].every((one) => one.scrollWidth <= one.clientWidth + 1),
                ),
                'it scrolls sideways',
              );
              await shoot(hers, 'panel-harbour-390');
              // A row of the list is reached by the keyboard and opens.
              await side(hers).getByRole('link', { name: 'South 1' }).focus();
              await hers.keyboard.press('Enter');
              await hers.waitForLoadState('load');
              assert.match(
                await hers.locator('main h1').first().innerText(),
                /South 1/u,
              );
              await side(hers)
                .getByRole('button', { name: 'Close the panel' })
                .focus();
              await hers.keyboard.press('Enter');
              assert.ok(await side(hers).isHidden());
              assert.ok(
                await button(hers).evaluate(
                  (one) => one === document.activeElement,
                ),
              );
              await hers.setViewportSize({ width: 1440, height: 900 });
            },
          );

          await t.test(
            'a panel with the talk alone: a closed chat that asks for a yes is found and answered, by the keyboard and on a phone',
            async () => {
              await app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) =>
                  app.runtime.agentRuns!.limitsOf(view, COMPANY).add({
                    limitId: randomUUID(),
                    kinds: 'all',
                    recordTypeIds: [`${N}entity.${MOORINGS}`],
                    how: 'ask',
                    when: 'always',
                    above: null,
                  }),
              );
              const spare = await mooring('Spare 7');
              const page = await as('buyer');
              await page.setViewportSize({ width: 390, height: 844 });
              await open(page, north);
              assert.equal(await button(page).innerText(), 'Desk');
              await button(page).click();
              await say(page, side(page), `Archive ${spare}`);
              await has(side(page), new RegExp(spare, 'u'));
              await side(page)
                .getByRole('button', { name: 'New chat' })
                .first()
                .click();
              await say(page, side(page), 'Never ending work');
              await has(side(page), /I am at it/u);
              const others = side(page).getByRole('button', {
                name: /^Other chats/u,
              });
              await has(others, /1/u);
              // Shut, the button in the top bar says it.
              await side(page)
                .getByRole('button', { name: 'Close the panel' })
                .click();
              await has(button(page), /1/u);
              assert.equal(
                await page
                  .locator('[data-live-badge]')
                  .getAttribute('aria-label'),
                '1 chat needs you',
              );
              await button(page).focus();
              await page.keyboard.press('Enter');
              const here = (one: Locator) =>
                one.evaluate((node) => node === document.activeElement);
              for (let n = 0; n < 12 && !(await here(others)); n += 1)
                await page.keyboard.press('Shift+Tab');
              assert.ok(await here(others), 'not reached by the keyboard');
              await page.keyboard.press('Enter');
              const list = side(page).getByRole('navigation', {
                name: 'Other chats',
              });
              await has(
                list,
                /Needs you[\s\S]*Archive[\s\S]*Working[\s\S]*Never/u,
              );
              await shoot(page, 'panel-other-chats-390');
              const asks = list.locator(
                '[data-live-group=needsYou] .live-chat',
              );
              for (let n = 0; n < 6 && !(await here(asks)); n += 1)
                await page.keyboard.press('ArrowUp');
              await page.keyboard.press('Enter');
              const yes = side(page).getByRole('button', {
                name: 'Yes, do it',
              });
              await yes.waitFor();
              for (let n = 0; n < 12 && !(await here(yes)); n += 1)
                await page.keyboard.press('Shift+Tab');
              assert.ok(await here(yes), 'the yes is not reached');
              await page.keyboard.press('Enter');
              await has(side(page), /You said yes\./u);
              await side(page)
                .locator('[data-live-needs]')
                .waitFor({ state: 'hidden' });
              // The one that runs is stopped from the list.
              await others.click();
              await list.getByRole('button', { name: /^Stop Never/u }).click();
              await has(list, /Resting[\s\S]*Never ending work/u);

              // On a page of the company, where the talk stands alone too.
              await side(page)
                .getByRole('button', { name: 'Close the panel' })
                .click();
              await quay(page);
              const talk = page.locator(
                '[data-own-page] [data-live-holder=talk]',
              );
              await talk.getByRole('button', { name: /^Other chats/u }).click();
              await talk
                .getByRole('button', { name: /^Never ending work/u })
                .click();
              await has(talk, /I am at it|Never ending work/u);
              assert.ok(await talk.getByLabel('Ask the assistant').isVisible());
              assert.ok(
                await page.evaluate(
                  () =>
                    document.documentElement.scrollWidth <=
                    document.documentElement.clientWidth,
                ),
              );
              await page.context().close();
            },
          );

          await t.test(
            'parts of another engine above and below a talk that stands alone: each has its own rows, words and presses, on a phone',
            async () => {
              // One role more for her, whose panel comes first by its name.
              const yard = [
                tenantId,
                environmentId,
                await who('manager'),
                roleIds.get('yard'),
              ];
              await pool.query(
                `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
                 VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)`,
                yard,
              );
              try {
                const spare = await mooring('Spare 8');
                const page = await as('manager');
                const ticked: string[] = [];
                page.on('request', (request) => {
                  if (/[?&]\w+=tick$/u.test(request.url()))
                    ticked.push(new URL(request.url()).search);
                });
                await page.setViewportSize({ width: 390, height: 844 });
                await open(page, north);
                assert.equal(await button(page).innerText(), 'All hands');
                await button(page).click();
                const region = (name: string) =>
                  side(page).getByRole('region', { name, exact: true });
                const [pumps, book, errands] = [
                  region('My pumps'),
                  region('My logbook'),
                  region('My errands'),
                ];
                const talk = side(page).locator('.side-body');
                const box = book.getByLabel('Write in the logbook');
                await has(pumps, /Working[\s\S]*North pump/u);

                // What is written in a talk goes to that talk.
                await box.fill('Low water at six');
                await box.press('Enter');
                for (let n = 0; n < 50 && !logged.size; n += 1)
                  await page.waitForTimeout(100);
                await has(book, /Low water at six/u);
                assert.deepEqual([...logged.values()], [['Low water at six']]);
                await say(page, talk, `Archive ${spare}`);
                await talk.locator('[data-live-plan]').waitFor();
                await side(page)
                  .getByRole('button', { name: 'New chat' })
                  .click();
                await say(page, talk, 'Never ending work');
                await has(talk, /I am at it/u);
                assert.doesNotMatch(await talk.innerText(), /Low water/u);
                assert.doesNotMatch(await book.innerText(), /Archive|Never/u);

                // The chat that waits is found, in a list of its own rows alone.
                const others = side(page).getByRole('button', {
                  name: /^Other chats/u,
                });
                await has(others, /1/u);
                const list = side(page).getByRole('navigation', {
                  name: 'Other chats',
                });
                const place = async (one: Locator) => {
                  const { x, y, width, height } = (await one.boundingBox())!;
                  return [x, y, width, height].map(Math.round);
                };
                const pumpsAt = await place(pumps);
                await others.click();
                await has(list, /Needs you[\s\S]*Archive/u);
                assert.doesNotMatch(await list.innerText(), /North pump/u);
                await has(pumps, /Working[\s\S]*North pump/u);
                assert.doesNotMatch(await pumps.innerText(), /Archive|Never/u);
                // It covers the place of the talk and nothing else.
                assert.deepEqual(await place(list), await place(talk));
                assert.deepEqual(await place(pumps), pumpsAt);
                await shoot(page, 'panel-other-engine-390');
                await others.click();
                await list.waitFor({ state: 'hidden' });
                await others.click();
                await list
                  .locator('[data-live-group=needsYou] .live-chat')
                  .click();
                await talk.getByRole('button', { name: 'Yes, do it' }).click();
                await has(talk, /You said yes\./u);

                // An errand is an errand, and no task of the AI.
                await errands.getByLabel('New task').fill('Buy rope');
                await errands.getByLabel('New task').press('Enter');
                await errands
                  .getByRole('checkbox', { name: 'Buy rope' })
                  .waitFor();
                assert.deepEqual(ticked, ['?live=tick']);

                // Words not sent stay with the company they were begun in.
                await box.fill('Half a line');
                await open(page, abroad, second);
                await has(pumps, /North pump/u);
                assert.equal(await box.inputValue(), '');
                await open(page, north);
                await has(pumps, /North pump/u);
                assert.equal(await box.inputValue(), 'Half a line');

                await others.click();
                await list
                  .getByRole('button', { name: /^Stop Never/u })
                  .click();
                await has(list, /Resting[\s\S]*Never ending work/u);
                await page.context().close();
              } finally {
                await pool.query(
                  `DELETE FROM platform.current_policy_memberships
                  WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND role_id=$4`,
                  yard,
                );
              }
            },
          );

          await t.test(
            'by hand: the talk stays, and a change made while somebody writes leaves their words',
            async () => {
              const page = await as('manager');
              await open(page, north);
              await button(page).click();
              await has(side(page), /North pump/u);
              await side(page)
                .getByRole('button', { name: 'New chat' })
                .click();
              const box = side(page).getByLabel('Ask the assistant');
              await box.fill('Not sent yet');

              await formOf(/“Quay side”: change/u);
              await hers.locator('[data-offer-note]').waitFor();
              await has(
                hers.locator('[data-offer-note]'),
                /“A chat with the AI” stays in it/u,
              );
              await shoot(hers, 'panel-customize-1440', true);
              const part = (at: number) =>
                hers.locator(`select[name="parts:${String(at)}"]`);
              // Without the talk it is refused, in words. (The program that
              // compiles a change does not know this file's pumps.)
              await part(5).selectOption('');
              await part(2).selectOption('');
              await hers.getByRole('button', { name: 'Draft change' }).click();
              await hers.waitForLoadState('load', { timeout: 180_000 });
              await has(
                hers.locator('main'),
                /Leave “A chat with the AI” in the panel/u,
              );
              await formOf(/“Quay side”: change/u);
              await part(1).selectOption(CARD);
              await part(5).selectOption('');
              await hers.getByRole('button', { name: 'Draft change' }).click();
              await hers.waitForLoadState('load', { timeout: 180_000 });
              await has(
                hers.locator('body'),
                /“Quay side” is the panel at the right of every page for “Harbour”/u,
              );
              await publish();

              // She writes on, on the page that was open all the time.
              assert.equal(await box.inputValue(), 'Not sent yet');
              await box.press('End');
              await page.keyboard.type(', and more');
              await page.reload();
              assert.equal(await box.inputValue(), 'Not sent yet, and more');
              await has(side(page), /Moorings[\s\S]*2/u);
              assert.doesNotMatch(
                await side(page).innerText(),
                /North pump|South 1/u,
              );
              await page.context().close();
            },
          );

          await t.test(
            'by talking: the other panel gets the list, and is taken off again',
            async () => {
              const talk = async (words: string, member: object) => {
                answer = { kind: 'declareFirstPage', page: DESK, ...member };
                await hers.goto(`${app.baseUrl}/?customize`);
                await hers
                  .locator('form[data-customize-form="ask"] textarea')
                  .fill(words);
                await hers.getByRole('button', { name: 'Draft it' }).click();
                await publish();
              };
              await talk('Show the office the moorings in their panel', {
                parts: [CARD, LIST, TALK],
              });
              await open(his, north);
              await has(side(his), BOTH);
              await talk('Give the office the panel as it comes', {
                parts: [],
              });
              await open(his, north);
              assert.equal(await button(his).innerText(), 'Assistant');
              assert.equal(await his.locator('[data-side-part]').count(), 0);
              assert.deepEqual(faults, []);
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
