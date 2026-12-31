// postgres-suite: postgres-851 (estimate 300 s)
/**
 * CHAT-BLOCK-1 in Chromium, on a record type and an engine that no line of the
 * program names (`live-parts-fixture.ts`). By clicking in Customize the owner
 * puts the harbour radio on a mooring's page as a talk, and takes it off again.
 * A role's page holds a person's pumps, their errands and their chats with the
 * AI. Ana and Ben open the same pages: each has their own, and the radio has the
 * calls of both, each with who made it. Of 201, 230 and 430 calls the last ones
 * stand there, with a way to the older. A second company has none of it. Ben's
 * right ends while his page is open: the next reading shows nothing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { chromium, type Locator, type Page } from '@playwright/test';

import { MOST_LOOKS } from '../../apps/api/src/assistant-runs.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  AI_CHATS_SOURCE,
  AI_TALK_SOURCE,
} from '../../packages/canonical-model/src/ai-chats-source.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import type { ModelAdapter } from '../../packages/operations-agent/src/index.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver, type DemoActor } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  asked as halves,
  callers,
  ERRANDS,
  MOORINGS,
  PUMPS,
  RADIO,
  said as calls,
} from '../helpers/live-parts-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const N = 'northstar.app:';
const ROLE = 'harbour';
/** What a person types is never markup, wherever it is shown. */
const NASTY =
  '<img src=x onerror="document.title=1"> [go](javascript:1) </script>';

/** The made-up model says back what it heard. */
const echo: ModelAdapter = {
  modelId: 'made-up',
  next({ conversation, onText, signal }) {
    const last = conversation.findLast(({ role }) => role === 'user')!;
    const heard = (last.role === 'user' ? last.text : '')
      .split('\n\nContext (JSON)')[0]!
      .split('\n\n')
      .at(-1)!;
    // One that never comes to its end, until it is stopped.
    if (heard.startsWith('Never ending'))
      return new Promise((_, stopped) => {
        signal?.addEventListener('abort', () => stopped(new Error('stopped')));
      });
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

function harbour(): CustomizationPatch[] {
  const chain: unknown[] = [
    {
      kind: 'addRecordType',
      label: 'Moorings',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'saveStaffRole',
      role: {
        roleKey: ROLE,
        label: 'Harbour',
        applicationPermissions: [`${N}permission.${MOORINGS}_read`],
      },
    },
    {
      kind: 'declareFirstPage',
      roleKey: ROLE,
      parts: [
        `known ${PUMPS} as standing`,
        `known ${AI_CHATS_SOURCE} as standing`,
        `known ${AI_TALK_SOURCE} as talk`,
        `known ${ERRANDS} as ticks`,
      ],
    },
  ];
  return chain as CustomizationPatch[];
}

test(
  'a talk, what runs and tasks on pages of a company nobody named, each person with their own',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'live-parts',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(harbour()),
          databaseUrl,
          port: 0,
          tenantSlug: 'live-parts',
          assistantModel: () => Promise.resolve(echo),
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
          const ana = await who('manager');
          const ben = await who('buyer');
          callers.set(ana, 'Ana');
          callers.set(ben, 'Ben');
          // Both have the role whose page this is, beside what they may do.
          const role = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
             VALUES ($1,$2,$3::uuid,'staff-business:' || $4 || ':' || $3::text)`,
            [tenantId, environmentId, role, ROLE],
          );
          for (const person of [ana, ben])
            await pool.query(
              `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)`,
              [tenantId, environmentId, person, role],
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
              [`${N}field.legal_entity_code`]: 'LIVB',
              [`${N}field.legal_entity_is_default`]: false,
              [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
            },
          });
          const mooring = (name: string, legalEntityId: string = COMPANY) =>
            made(MOORINGS, {
              legalEntityId,
              values: { [`${N}field.${MOORINGS}_name`]: name },
            });
          const north = await mooring('North 4');
          const south = await mooring('South 1');
          const east = await mooring('East 2');
          const west = await mooring('West 6');
          const abroad = await mooring('Abroad 9', second);

          const faults: string[] = [];
          const as = async (actor: DemoActor) => {
            const context = await browser.newContext();
            await context.addCookies([
              { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
            ]);
            const page = await context.newPage();
            // A fault of the script is a fault, also where nobody sees it.
            page.on('pageerror', (error) => faults.push(error.message));
            page.setDefaultTimeout(20_000);
            return page;
          };
          const [hers, his] = [await as('manager'), await as('buyer')];
          /** Pictures for a person to look at; without the setting, nothing. */
          const shoot = async (page: Page, name: string) => {
            const out = process.env.LOOK_EVIDENCE_OUT;
            if (!out) return;
            mkdirSync(out, { recursive: true });
            for (const [width, height] of [
              [1440, 900],
              [390, 844],
            ] as const) {
              await page.setViewportSize({ width, height });
              await page.waitForTimeout(200);
              await page.screenshot({
                path: join(out, `live-${name}-${String(width)}.png`),
                fullPage: true,
              });
              assert.ok(
                await page.evaluate(
                  () =>
                    document.documentElement.scrollWidth <=
                    document.documentElement.clientWidth,
                ),
                `${name} scrolls sideways at ${String(width)}`,
              );
            }
            await page.setViewportSize({ width: 1280, height: 720 });
          };
          const open = (page: Page, id: string, company: string = COMPANY) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.${MOORINGS}_detail&record=${id}&${N}parameter.${MOORINGS}_get_legal_entity_scope=${company}`,
            );
          const home = (page: Page, company: string = COMPANY) =>
            page.goto(`${app.baseUrl}/?home=${ROLE}&company=${company}`);
          const part = (page: Page, name: string) =>
            page.locator('main').getByRole('region', { name, exact: true });
          /** What a person sees: words that are there and hidden do not count. */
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
          const arrange = async () => {
            await hers.goto(`${app.baseUrl}/?customize`);
            const choose = hers.locator('#customize-layout-page');
            await choose.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
            });
            await choose.selectOption(`${N}surface.${MOORINGS}_detail/detail`);
            await hers.getByRole('button', { name: 'Choose page' }).click();
            await hers.waitForLoadState('load');
          };
          const publish = async (press: Locator) => {
            await press.click({ timeout: 180_000 });
            await hers.waitForLoadState('load', { timeout: 180_000 });
            for (const step of ['Approve', 'Activate now'] as const) {
              const button = hers
                .getByRole('button', { name: step, exact: true })
                .first();
              await button.waitFor().catch(async () => {
                assert.fail(
                  `no ${step}: ${(await hers.locator('main').innerText()).slice(0, 1500)}`,
                );
              });
              await button.click({ timeout: 180_000 });
              await hers.waitForLoadState('load', { timeout: 180_000 });
            }
          };

          await t.test(
            'by clicking: the radio stands on a mooring’s page as a talk',
            async () => {
              await open(hers, north);
              assert.equal(
                await part(hers, 'Radio of this mooring').count(),
                0,
              );
              await arrange();
              const offer = hers.locator('[data-part-add] > details').filter({
                has: hers.locator('> summary', { hasText: /^Harbour radio$/u }),
              });
              await offer.locator('> summary').click();
              await offer
                .locator('input[name="label"]')
                .fill('Radio of this mooring');
              // It is offered as what it is.
              assert.equal(
                await offer.locator('select[name="entry:0:show"]').inputValue(),
                'talk',
              );
              await publish(
                offer.getByRole('button', { name: 'Add to this page' }),
              );
              await open(hers, north);
              await has(
                part(hers, 'Radio of this mooring'),
                /Nothing was said yet/u,
              );
            },
          );

          await t.test(
            'two people on one mooring: the words of both, each with who said it, as text',
            async () => {
              await open(his, north);
              const radio = part(hers, 'Radio of this mooring');
              await radio.getByLabel('Call the harbour').fill(NASTY);
              await radio.getByRole('button', { name: 'Send' }).click();
              await has(radio.locator('[data-live-other]'), /Ana/u);
              const there = part(his, 'Radio of this mooring');
              // His page asks again by itself.
              await has(there.locator('[data-live-other]'), /Ana/u);
              assert.equal(
                await there.locator('.live-words').innerText(),
                NASTY,
              );
              assert.equal(await there.locator('img, script, a').count(), 0);
              await there.getByLabel('Call the harbour').fill('Heard you');
              await there.getByLabel('Call the harbour').press('Enter');
              await has(
                there.locator('[data-live-other]').nth(1),
                /Ben[\s\S]*Heard you/u,
              );
              assert.equal(await there.locator('[data-live-said]').count(), 0);
              await shoot(his, 'record');
              await open(his, south);
              await has(
                part(his, 'Radio of this mooring'),
                /Nothing was said yet/u,
              );
              assert.equal(calls.length, 2);
            },
          );

          /** What the door answers to a person who sends this by hand. */
          const door = async (page: Page, what: string, body: object) =>
            page.evaluate(
              async ([to, sent]) => {
                const answer = await fetch('/?live=' + to, {
                  method: 'POST',
                  headers: {
                    'content-type': 'application/json',
                    'x-northstar-live': '1',
                  },
                  body: JSON.stringify(sent),
                });
                return { status: answer.status, text: await answer.text() };
              },
              [what, body] as const,
            );
          const about = (recordId: string) => ({
            source: RADIO,
            screen: {
              surfaceId: `${N}surface.${MOORINGS}_detail`,
              recordId,
            },
            page: `?surface=${N}surface.${MOORINGS}_detail&record=${recordId}&${N}parameter.${MOORINGS}_get_legal_entity_scope=${COMPANY}`,
          });

          await t.test(
            'of 201 calls, of 230 and of 430 the last ones stand there; the older ones are a press away, or two; one that comes meanwhile is seen once',
            async () => {
              const radio = part(hers, 'Radio of this mooring');
              const words = () => radio.locator('.live-words').allInnerTexts();
              const older = radio.getByRole('button', { name: 'Show older' });
              const until = async (
                what: string,
                holds: () => Promise<boolean>,
              ) => {
                const over = Date.now() + 20_000;
                while (!(await holds())) {
                  if (Date.now() > over)
                    assert.fail(`${what}: ${(await words()).join(', ')}`);
                  await new Promise((done) => setTimeout(done, 100));
                }
              };
              for (const [at, many] of [
                [south, 201],
                [east, 230],
                [west, 430],
              ] as const) {
                const call = (no: number) =>
                  calls.push({
                    at: `${N}entity.${MOORINGS} ${at} ${COMPANY}`,
                    who: 'Cas',
                    words: `Call ${String(no)}.`,
                  });
                for (let no = 1; no <= many; no += 1) call(no);
                const upTo = (from: number, to: number) =>
                  Array.from(
                    { length: to - from + 1 },
                    (_, index) => `Call ${String(from + index)}.`,
                  );
                await open(hers, at);
                await until('the last one', async () =>
                  (await words()).includes(`Call ${String(many)}.`),
                );
                assert.deepEqual(await words(), upTo(many - 199, many));
                await has(radio, /There are older ones\./u);
                assert.ok(
                  await radio
                    .locator('[data-live-log]')
                    .evaluate(
                      (log) =>
                        log.scrollHeight - log.scrollTop - log.clientHeight < 2,
                    ),
                  'the last one is not on the screen',
                );
                // The window moves by one, and nothing is lost or told twice.
                call(many + 1);
                await until('the new one', async () =>
                  (await words()).includes(`Call ${String(many + 1)}.`),
                );
                assert.deepEqual(await words(), upTo(many - 199, many + 1));
                // By the keyboard: the place stays, and the button goes.
                await older.press('Enter');
                if (many > 400) {
                  await until('some of the older ones', async () =>
                    (await words()).includes(`Call ${String(many - 399)}.`),
                  );
                  assert.deepEqual(await words(), upTo(many - 399, many + 1));
                  // There are more: the button is on again, with the keyboard.
                  assert.ok(await older.isEnabled());
                  assert.ok(
                    await older.evaluate(
                      (one) => one === document.activeElement,
                    ),
                  );
                  await hers.keyboard.press('Enter');
                }
                await until('the older ones', async () =>
                  (await words()).includes('Call 1.'),
                );
                assert.deepEqual(await words(), upTo(1, many + 1));
                assert.equal(await older.count(), 0);
                assert.doesNotMatch(await radio.innerText(), /older ones/u);
                assert.ok(
                  await radio
                    .locator('[data-live-log]')
                    .evaluate((log) => log === document.activeElement),
                );
                call(many + 2);
                await until('one more', async () =>
                  (await words()).includes(`Call ${String(many + 2)}.`),
                );
                assert.deepEqual(await words(), upTo(1, many + 2));
              }
              // Her own word, from entry 201 on, stands there once.
              await radio.getByLabel('Call the harbour').fill('I am here');
              await radio.getByRole('button', { name: 'Send' }).click();
              await until('her own', async () =>
                (await words()).includes('I am here'),
              );
              assert.equal(await radio.locator('.live-sending').count(), 0);
            },
          );

          await t.test(
            'what was typed at one mooring does not stand in the box of the next',
            async () => {
              const box = part(hers, 'Radio of this mooring').getByLabel(
                'Call the harbour',
              );
              await open(hers, east);
              await box.fill('Only for East');
              await open(hers, south);
              assert.equal(await box.inputValue(), '');
              await open(hers, east);
              assert.equal(await box.inputValue(), 'Only for East');
              await box.fill('');
            },
          );

          await t.test(
            'the door proves the record of a talk: to one that is not there nothing is said',
            async () => {
              const had = calls.length;
              for (const what of ['say', 'watch', 'older'])
                assert.equal(
                  (
                    await door(hers, what, {
                      ...about(randomUUID()),
                      text: 'Into the void',
                      before: 'call-1',
                    })
                  ).status,
                  404,
                  what,
                );
              assert.equal(calls.length, had);
            },
          );

          await t.test(
            'a page of a role: pumps with Stop, errands to tick, each person their own',
            async () => {
              await home(hers);
              await home(his);
              const pumps = (page: Page) => part(page, 'My pumps');
              const errands = (page: Page) => part(page, 'My errands');
              await has(pumps(hers), /Working[\s\S]*North pump[\s\S]*Pumping/u);
              // How far back it goes is said, as every list says it.
              await has(
                pumps(hers),
                /Only the last 90 days, from [A-Z][a-z]{2} \d+, 20\d\d on\./u,
              );
              await pumps(hers)
                .getByRole('button', { name: 'Stop North pump' })
                .click();
              await has(pumps(hers), /Done[\s\S]*North pump[\s\S]*Stopped/u);
              await errands(hers).getByLabel('New task').fill('Buy rope');
              await errands(hers).getByLabel('New task').press('Enter');
              await errands(hers)
                .getByRole('checkbox', { name: 'Buy rope' })
                .click();
              await has(errands(hers), /Over \(1\)/u);
              await his.reload();
              await has(pumps(his), /Working[\s\S]*North pump[\s\S]*Pumping/u);
              await has(errands(his), /Nothing is open/u);
            },
          );

          await t.test(
            'the door proves each row an act names: one before another, and one that names none',
            async () => {
              const mine = {
                source: ERRANDS,
                screen: null,
                page: `?home=${ROLE}&company=${COMPANY}`,
              };
              for (const title of ['Paint the post', 'Oil the winch'])
                await door(hers, 'tick', { ...mine, do: 'add', title });
              halves.length = 0;
              // The engine of this list trusts what it is given.
              for (const body of [
                { do: 'move', task: 'e2', before: 'e9' },
                { do: 'move', before: 'e2' },
                { do: 'done' },
              ]) {
                const answer = await door(hers, 'tick', { ...mine, ...body });
                assert.equal(answer.status, 409, JSON.stringify(body));
                assert.match(answer.text, /This is not here any more\./u);
              }
              const pumps = { ...mine, source: PUMPS };
              assert.equal((await door(his, 'stop', pumps)).status, 409);
              assert.deepEqual(halves, []);
              await hers.reload();
              const errands = part(hers, 'My errands');
              await errands
                .getByRole('button', { name: 'Move up: Oil the winch' })
                .click();
              await has(errands, /Oil the winch[\s\S]*Paint the post/u);
              assert.deepEqual(halves, ['e3 before e2']);
            },
          );

          let secret = '';
          await t.test(
            'chats of the AI on a page both open: everybody sees only their own',
            async () => {
              const list = (page: Page) => part(page, 'My chats with the AI');
              const talk = (page: Page) => part(page, 'A chat with the AI');
              // Their list stands on the page, so the talk offers no second one.
              assert.equal(
                await talk(hers)
                  .getByRole('button', { name: /^Other chats/u })
                  .count(),
                0,
              );
              await talk(hers)
                .getByLabel('Ask the assistant')
                .fill('The secret of Ana');
              await talk(hers).getByRole('button', { name: 'Send' }).click();
              await has(talk(hers), /Heard: The secret of Ana/u);
              await has(list(hers), /Resting[\s\S]*The secret of Ana/u);
              // Another one beside it, and back by a press on the list.
              await talk(hers)
                .getByRole('button', { name: 'New chat' })
                .click();
              await has(talk(hers), /Write what you want done/u);
              await list(hers)
                .getByRole('button', { name: /The secret of Ana/u })
                .click();
              await has(talk(hers), /Heard: The secret of Ana/u);
              secret = (await list(hers)
                .locator('[data-chat]')
                .first()
                .getAttribute('data-chat'))!;
              await his.reload();
              await has(list(his), /No chats yet/u);
              assert.doesNotMatch(await his.content(), /secret/u);
              // Her number in his hands is a talk that is not there.
              const asked = await his.evaluate(
                async ([id, search]) =>
                  Promise.all(
                    ['watch', 'rename', 'stop', 'decide', 'undo'].map(
                      async (what) => {
                        const answer = await fetch('/?assistant=' + what, {
                          method: 'POST',
                          headers: {
                            'content-type': 'application/json',
                            'x-northstar-assistant': '1',
                          },
                          body: JSON.stringify({
                            conversation: id,
                            name: 'Mine now',
                            page: search,
                            screen: null,
                          }),
                        });
                        return [what, answer.status, await answer.text()];
                      },
                    ),
                  ),
                [secret, `?home=${ROLE}&company=${COMPANY}`] as const,
              );
              for (const [what, , words] of asked)
                assert.doesNotMatch(String(words), /secret|Ana/u, String(what));
              assert.equal(asked[0]![1], 204);
              await hers.reload();
              await has(list(hers), /The secret of Ana/u);
              await has(talk(hers), /Heard: The secret of Ana/u);
              await shoot(hers, 'role');
            },
          );

          await t.test(
            'a live talk that waits holds no connection of the database, and there is a limit for each person',
            async () => {
              const ask = (actor: DemoActor, what: string, body: object) => {
                const leave = new AbortController();
                return {
                  leave,
                  answer: fetch(`${app.baseUrl}/?assistant=${what}`, {
                    method: 'POST',
                    signal: leave.signal,
                    headers: {
                      cookie: `northstar-demo-actor=${actor}`,
                      origin: app.baseUrl,
                      'content-type': 'application/json',
                      'x-northstar-assistant': '1',
                    },
                    body: JSON.stringify({
                      page: `?company=${COMPANY}`,
                      screen: null,
                      ...body,
                    }),
                  }),
                };
              };
              const begin = async (actor: DemoActor) =>
                (
                  (await (
                    await ask(actor, 'say', {
                      startId: randomUUID(),
                      text: 'Never ending',
                    }).answer
                  ).json()) as { id: string }
                ).id;
              const id = await begin('manager');
              const looks = Array.from({ length: MOST_LOOKS.person }, () =>
                ask('manager', 'watch', { conversation: id, after: 0 }),
              );
              const answers = await Promise.all(
                looks.map(({ answer }) => answer),
              );
              /** Reads on, and says whether it came to its end. */
              const ends = async (answer: Response, within: number) => {
                const reader = answer.body!.getReader();
                const over = Date.now() + within;
                while (Date.now() < over) {
                  const next = await Promise.race([
                    reader.read(),
                    new Promise<null>((done) =>
                      setTimeout(done, over - Date.now(), null),
                    ),
                  ]);
                  if (next?.done) return true;
                }
                return false;
              };
              const one = await ask('manager', 'watch', {
                conversation: id,
                after: 0,
              }).answer;
              const told = await one.text();
              assert.match(told, /"type":"state"/u);
              assert.match(told, /Never ending/u);
              // Somebody else is not held back by it.
              const other = await begin('buyer');
              const his = ask('buyer', 'watch', {
                conversation: other,
                after: 0,
              });
              assert.equal(await ends(await his.answer, 1_500), false);
              assert.equal(await ends(answers[0]!, 1_500), false);
              const { rows } = await pool.query<{ held: number }>(
                `SELECT count(*)::int AS held FROM pg_stat_activity
                  WHERE datname=current_database() AND usename='north_star_runtime'
                    AND state LIKE 'idle in transaction%'
                    AND state_change < clock_timestamp()-interval '1 second'`,
              );
              assert.equal(rows[0]!.held, 0);
              looks.forEach(({ leave }) => leave.abort());
              his.leave.abort();
              // Who went away makes room again.
              await new Promise((done) => setTimeout(done, 300));
              const again = ask('manager', 'watch', {
                conversation: id,
                after: 0,
              });
              assert.equal(await ends(await again.answer, 1_000), false);
              again.leave.abort();
              await ask('manager', 'stopAll', {}).answer;
              await ask('buyer', 'stopAll', {}).answer;
            },
          );

          await t.test('a second company sees none of it', async () => {
            await open(hers, abroad, second);
            await has(
              part(hers, 'Radio of this mooring'),
              /Nothing was said yet/u,
            );
            await home(hers, second);
            await has(part(hers, 'My chats with the AI'), /No chats yet/u);
            await has(part(hers, 'My pumps'), /Working[\s\S]*North pump/u);
            await has(part(hers, 'My errands'), /Nothing is open/u);
            assert.doesNotMatch(await hers.content(), /secret|Buy rope/u);
          });

          await t.test(
            'a right that ends while the page is open: the next reading shows nothing',
            async () => {
              await open(his, north);
              const radio = part(his, 'Radio of this mooring');
              await has(radio, /Heard you/u);
              const { rowCount } = await pool.query(
                `UPDATE platform.current_policy_permission_grants g SET revoked_at=statement_timestamp()
                   FROM platform.current_policy_memberships m
                  WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                    AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                    AND g.resource_id=$4 AND g.revoked_at IS NULL`,
                [tenantId, environmentId, ben, `${N}entity.${MOORINGS}`],
              );
              assert.ok(rowCount, 'Ben held no right to moorings before');
              await radio
                .locator('[data-live-other]')
                .first()
                .waitFor({ state: 'detached' });
              assert.doesNotMatch(await radio.innerText(), /Heard you|Ana/u);
              // Never told as nothing.
              await has(radio, /Not shown to you\./u);
            },
          );

          await t.test('by clicking: it is taken off again', async () => {
            await arrange();
            await publish(
              hers
                .locator('[data-layout-part]', {
                  has: hers.locator('h2', { hasText: 'Radio of this mooring' }),
                })
                .getByRole('button', { name: 'Take off this page' }),
            );
            await open(hers, north);
            assert.equal(await part(hers, 'Radio of this mooring').count(), 0);
            // The door serves no source that no page shows.
            const status = await hers.evaluate(
              async ([source, search]) =>
                (
                  await fetch('/?live=watch', {
                    method: 'POST',
                    headers: {
                      'content-type': 'application/json',
                      'x-northstar-live': '1',
                    },
                    body: JSON.stringify({
                      source,
                      page: search,
                      screen: {
                        surfaceId: new URLSearchParams(search).get('surface'),
                        recordId: new URLSearchParams(search).get('record'),
                      },
                    }),
                  })
                ).status,
              [RADIO, new URL(hers.url()).search] as const,
            );
            assert.equal(status, 404);
            assert.deepEqual(faults, []);
          });
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
