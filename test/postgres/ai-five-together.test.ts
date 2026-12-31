// postgres-suite: postgres-857 (estimate 150 s)
/**
 * AI-JOIN-1: the five AI packets at once, in one company, in Chromium, on a
 * record type that no line of the program names and with a scripted model.
 *
 * A company arranged its panel (PAGES-1, CHAT-BLOCK-1) and holds its AI back
 * from many changes at once, by the form of its own button (AI-BASE-1,
 * BUTTON-FORMS-1). In the panel the AI starts a change to many records that is
 * over that limit (BULK-1), is told to ask a colleague first (ASK-PERSON-1),
 * gets the answer, goes on after a yes, is stopped in the middle and undone. The
 * colleague and a second company see nothing of it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { NO_OTHER_CURRENCIES } from '../helpers/books-design.js';
import {
  chromium,
  type FrameLocator,
  type Locator,
  type Page,
} from '@playwright/test';

import {
  AI_CHATS_SOURCE,
  AI_TALK_SOURCE,
} from '../../packages/canonical-model/src/ai-chats-source.js';
import type { ModelAdapter } from '../../packages/operations-agent/src/index.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryResultEnvelope,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { aiLimitButtons } from '../helpers/ai-limit-buttons.js';
import {
  booksAuthored,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { ADD_LIMIT, COMPANY_PAGE } from '../helpers/not-an-owner.js';
import { questionList } from '../helpers/question-list.js';
import { tickedButton } from '../helpers/ticked-buttons.js';

const N = 'northstar.app:';
const BARRELS = 'custom_barrels';
const PRICE = `${N}field.${BARRELS}_prix`;
const WOOD = `${N}field.${BARRELS}_wood`;
const [ANA, BEN] = ['Ana Birch', 'Ben Cole'];
const MANY = 400;
const LIST = `list ${N}surface.${BARRELS}_list`;
const TALK = `known ${AI_TALK_SOURCE} as talk`;
const CHATS = `known ${AI_CHATS_SOURCE} as standing`;

// ------------------------------------------------------------ the scripted model
interface Call {
  readonly name: string;
  readonly input: unknown;
}
/** The job it began last, as its tools told it. */
let job = '';
const raise = (percent: string): Call => ({
  name: 'erp_plan',
  input: {
    intents: [
      {
        operationId: `${N}operation.${BARRELS}_update`,
        selection: { queryId: `${N}query.${BARRELS}_list` },
        change: {
          [PRICE]: {
            work: {
              kind: 'arithmetic',
              operator: 'multiply',
              left: { kind: 'field', fieldId: PRICE },
              right: {
                kind: 'decimalLiteral',
                value: String(1 + Number(percent) / 100),
              },
            },
          },
        },
      },
    ],
  },
});
const ask = (question: string): Call => ({
  name: 'person_ask',
  input: { who: BEN, question, answer: 'number' },
});
const answers: string[] = [];
function think(text: string, results: readonly string[]): Call | string {
  answers.push(...results.slice(-1));
  const said = results.at(-1) ?? '';
  const [, percent] =
    /"answer":\{"how":"answer","value":"(\d+)"\}/u.exec(text) ?? [];
  if (percent) return results.length ? `Then: ${said}` : raise(percent);
  if (text.includes('undo that'))
    return results.length
      ? `Undone: ${said}`
      : { name: 'erp_plan', input: { intents: [{ job, turn: 'undo' }] } };
  if (text.includes('ask Ben first'))
    return (
      [
        // What it saw in its own preview is not for him; then it is told what
        // else is not, and asks once more.
        ask('They are at 100.00 CAD now. How many percent up?'),
        ask('How many percent up shall the barrels go?'),
        ask('How many percent up shall the barrels go?'),
      ][results.length] ?? `Asked: ${said}`
    );
  if (text.includes('raise the barrels'))
    return results.length ? `Planned: ${said}` : raise('5');
  return 'heard';
}
const model: ModelAdapter = {
  modelId: 'made-up',
  next({ conversation }) {
    const at = conversation.findLastIndex(({ role }) => role === 'user');
    const { text } = conversation[at] as { text: string };
    const read = (from: number) =>
      conversation
        .slice(from)
        .flatMap((entry) =>
          entry.role === 'tool'
            ? entry.results.map(({ content }) => content)
            : [],
        );
    // After a Stop too, its talk says which job that was.
    for (const one of read(0))
      job = /"job":"([0-9a-f-]{36})"/u.exec(one)?.[1] ?? job;
    const results = read(at);
    const said = think(text, results);
    return Promise.resolve({
      text: typeof said === 'string' ? said : '',
      toolCalls:
        typeof said === 'string' ? [] : [{ ...said, id: randomUUID() }],
      stop: typeof said === 'string' ? 'end' : 'tools',
      usage: {
        inputTokens: 100,
        outputTokens: 10,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
    });
  },
};

test(
  'the five AI packets together: over a limit, a colleague asked, stopped and undone, and nobody else sees it',
  { timeout: 600_000 },
  async (t) => {
    const asks = questionList(booksAuthored([]));
    const limits = aiLimitButtons(booksAuthored([]));
    const plain = [
      NO_OTHER_CURRENCIES,
      ...asks.patches,
      ...limits,
      {
        kind: 'addRecordType',
        label: 'Barrels',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          // A company that works in French calls a price so.
          {
            label: 'Prix',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
          { label: 'Wood', type: 'choice', options: ['Oak', 'Pine'] },
        ],
      },
      {
        kind: 'saveStaffRole',
        role: {
          roleKey: 'cellar',
          label: 'Cellar',
          applicationPermissions: [`${N}permission.${BARRELS}_read`],
        },
      },
      {
        kind: 'declareFirstPage',
        title: 'Cellar side',
        roles: ['cellar'],
        menu: 'side',
        parts: [LIST, TALK, CHATS],
      },
      {
        kind: 'declareFirstPage',
        title: 'Cellar',
        roles: ['cellar'],
        menu: 'top',
        parts: [LIST, TALK, CHATS],
      },
    ] as unknown as readonly Json[];
    // The company's own button over its list, as Customize makes it.
    const chain = [
      ...plain,
      tickedButton(
        booksAuthored(plain) as Record<string, unknown>,
        {
          list: `${N}surface.${BARRELS}_list`,
          label: 'Reprice',
          action: `${N}operation.${BARRELS}_update`,
          together: 'each',
          askOnce: [PRICE],
        } as never,
      ) as unknown as Json,
    ];
    await withMonthlyBooks(
      'ai-five',
      chain,
      async (w) => {
        const { runtime } = w.app;
        const bulkJobs = runtime.bulkJobs!;
        const { tenantId, environmentId } = runtime.identity;
        const world = worldOver(runtime, 'ai-five', w.databaseUrl, 'ai-five');
        const as = <T>(actor: string, work: (view: never) => Promise<T>) =>
          runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            (view) => work(view as never),
          );
        const who = (actor: string) =>
          as(actor, (view: { principalId: string }) =>
            Promise.resolve(view.principalId),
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
        const barrel = (name: string, legalEntityId: string, wood = 'pine') =>
          made(BARRELS, {
            legalEntityId,
            values: {
              [`${N}field.${BARRELS}_name`]: name,
              [PRICE]: '100',
              [WOOD]: `${N}option.${BARRELS}_wood_${wood}`,
            },
          });
        const second = await made('legal_entity', {
          values: {
            [`${N}field.legal_entity_name`]: 'Second company',
            [`${N}field.legal_entity_code`]: 'SECD',
            [`${N}field.legal_entity_is_default`]: false,
            [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
          },
        });
        for (let at = 0; at < MANY; at += 8)
          await Promise.all(
            Array.from({ length: 8 }, (_, more) =>
              barrel(
                `Barrel ${String(at + more)}`,
                COMPANY,
                at === 0 ? 'oak' : 'pine',
              ),
            ),
          );
        await barrel('Abroad', second);
        // Both have the role and an account; Ben has no right to the barrels.
        const cellar = randomUUID();
        await w.pool.query(
          `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
           VALUES ($1,$2,$3::uuid,'staff-business:cellar:' || $3::text)`,
          [tenantId, environmentId, cellar],
        );
        for (const [actor, name] of [
          ['manager', ANA],
          ['buyer', BEN],
        ] as const) {
          const principal = await who(actor);
          await w.pool.query(
            `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES ($1,$2,$3,sha256(convert_to($4,'UTF8')),$4,'none','active')`,
            [tenantId, environmentId, principal, name],
          );
          await w.pool.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
             VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)`,
            [tenantId, environmentId, principal, cellar],
          );
        }
        const { rowCount } = await w.pool.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
             FROM platform.current_policy_memberships m
            WHERE m.principal_id=$1 AND m.role_id=g.role_id AND g.revoked_at IS NULL
              AND g.permission_id LIKE $2`,
          [await who('buyer'), `%${BARRELS}%`],
        );
        assert.ok(rowCount, 'Ben could not see the barrels anyway');

        const browser = await chromium.launch({
          ...(existsSync('/opt/pw-browsers/chromium')
            ? { executablePath: '/opt/pw-browsers/chromium' }
            : existsSync('/usr/bin/google-chrome')
              ? { channel: 'chrome' }
              : {}),
        });
        const faults: string[] = [];
        const opened = async (actor: string) => {
          const context = await browser.newContext({
            viewport: { width: 1280, height: 900 },
          });
          await context.addCookies([
            { name: 'northstar-demo-actor', value: actor, url: w.app.baseUrl },
          ]);
          const page = await context.newPage();
          page.on('pageerror', (error) => faults.push(error.message));
          page.setDefaultTimeout(20_000);
          return page;
        };
        const go = (page: Page, path: string) =>
          page.goto(new URL(path, w.app.baseUrl).href);
        const cellarPage = (company: string) =>
          `/?own=${encodeURIComponent(`${N}page.custom_cellar`)}&company=${company}`;
        const companyPage = `/?${new URLSearchParams({ surface: COMPANY_PAGE, record: COMPANY }).toString()}`;
        const side = (page: Page) => page.locator('[data-side-place]');
        const has = async (one: Locator, words: RegExp) => {
          const until = Date.now() + 20_000;
          for (;;) {
            const seen = await one
              .first()
              .innerText({ timeout: 1_000 })
              .catch(() => 'it is not there');
            if (words.test(seen)) return seen;
            if (Date.now() > until)
              assert.fail(
                `no ${String(words)}: ${seen}\n${answers.slice(-4).join('\n')}`,
              );
            await new Promise((done) => setTimeout(done, 100));
          }
        };
        const say = async (where: Locator, words: string) => {
          await where.getByLabel('Ask the assistant').fill(words);
          await where.getByRole('button', { name: 'Send' }).click();
        };
        /** How the barrels of this company stand: how often at which price. */
        const prices = async () => {
          const found: Record<string, number> = {};
          let cursor: string | null = null;
          do {
            const at: string | null = cursor;
            const page = (await as('manager', (view) =>
              runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${N}query.${BARRELS}_list`,
                arguments: {
                  includeArchived: false,
                  [`${N}parameter.${BARRELS}_list_legal_entity_scope`]: COMPANY,
                  list: {
                    cursor: at,
                    matchMode: 'substring',
                    pageSize: 100,
                    relationLabels: [],
                    schemaVersion: SHARED_LIST_QUERY_VERSION,
                    search: '',
                    sort: [],
                  },
                },
              }),
            )) as SemanticQueryResultEnvelope;
            for (const { values } of page.records) {
              const price = String(Number(values[PRICE]));
              found[price] = (found[price] ?? 0) + 1;
            }
            cursor = page.listCoverage?.nextCursor ?? null;
          } while (cursor);
          return found;
        };
        const jobs = async () =>
          (
            await w.pool.query<{ state: string; done: number; total: number }>(
              'SELECT state,done::int,total::int FROM platform.bulk_jobs ORDER BY made_at',
            )
          ).rows;
        try {
          const [ana, ben] = [await opened('manager'), await opened('buyer')];
          // Each part goes on where the one before ended.
          let failed = false;
          const part = (name: string, work: () => Promise<void>) =>
            t.test(name, async () => {
              assert.ok(!failed, 'an earlier part failed');
              failed = true;
              await work();
              failed = false;
            });

          await part(
            'an owner holds the AI back by the form of a button: one ask under the other',
            async () => {
              await go(ana, companyPage);
              await ana.getByText('Custom actions', { exact: true }).click();
              await ana.getByRole('button', { name: ADD_LIMIT }).click();
              const form = ana.locator('[data-step-ask]');
              await form.waitFor();
              const upTo = form.getByRole('button', {
                name: 'Show what goes with it',
              });
              // It stands under the box that others depend on, in that ask.
              assert.equal(await upTo.count(), 1);
              // A long list is a box that is typed in, a short one a menu.
              const answer = async (ask: string, words: string) => {
                const at = form.getByLabel(ask, { exact: true });
                if (
                  await at.evaluate((one) => one instanceof HTMLSelectElement)
                )
                  await at.selectOption({ label: words });
                else await at.fill(words);
              };
              await answer('On', 'Barrels');
              await upTo.click();
              await ana.waitForLoadState('load');
              const step = form.getByLabel('Step, line 1');
              assert.match(
                await step.evaluate((one) =>
                  [
                    ...((one as HTMLSelectElement).options ??
                      (one as HTMLInputElement).list!.options),
                  ]
                    .map((offered) => offered.label)
                    .join('; '),
                ),
                /Edit|Update|Archive/u,
              );
              for (const width of [1280, 390]) {
                await ana.setViewportSize({ width, height: 900 });
                const laid = await form
                  .locator('[data-asks] > .form-field:not(.ask-lines)')
                  .evaluateAll((all) =>
                    all.map((one) => {
                      const own = one.getBoundingClientRect();
                      const [label, box, press] = [
                        'label',
                        'select,input,textarea',
                        '[data-step-offers]',
                      ].map((what) =>
                        one.querySelector(what)?.getBoundingClientRect(),
                      );
                      return {
                        top: own.top,
                        bottom: own.bottom,
                        label: label!.bottom,
                        box: box!.top,
                        under: box!.bottom,
                        ...(press && { press: press.top, end: press.bottom }),
                      };
                    }),
                  );
                assert.ok(laid.length >= 7, String(laid.length));
                for (const [at, one] of laid.entries()) {
                  assert.ok(
                    one.label <= one.box + 1,
                    `${String(width)} ${String(at)}`,
                  );
                  assert.ok(at === 0 || one.top >= laid[at - 1]!.bottom - 1);
                  if (one.press !== undefined)
                    assert.ok(
                      one.press >= one.under - 1 && one.end! <= one.bottom + 1,
                    );
                }
              }
              await ana.setViewportSize({ width: 1280, height: 900 });
              await answer('The AI', 'Asks first');
              await answer('What', 'Many changes at once');
              await form.getByLabel(/^Only above this amount/u).fill('500');
              await form.getByRole('button', { name: 'Review' }).click();
              await ana.locator('[data-step-review] button').click();
              assert.match(
                await has(ana.locator('[data-step-done]'), /./u),
                /This holds now/u,
              );
              await go(ana, companyPage);
              await has(ana.locator('main'), /Many changes at once\s*Barrels/u);
            },
          );

          await part(
            'in the arranged panel the AI starts a change over the limit, and asks a colleague instead',
            async () => {
              await go(ana, cellarPage(COMPANY));
              const toggle = ana.locator('[data-side-toggle]');
              assert.equal(await toggle.innerText(), 'Cellar side');
              await toggle.click();
              const panel = side(ana);
              await has(panel, /Barrel \d/u);
              await say(panel, 'raise the barrels');
              const card = panel.locator('[data-live-plan]');
              await card.waitFor();
              const words = await card.innerText();
              assert.match(words, /Your company wants a person to say yes/u);
              assert.match(words, /above 500\.00 CAD in one chat/u);
              assert.match(
                words,
                new RegExp(`${String(MANY)} of ${String(MANY)}`, 'u'),
              );
              assert.deepEqual(await prices(), { 100: MANY });
              // Any other word is a no to it.
              await say(panel, 'No, ask Ben first');
              const asked = panel.locator('[data-live-asked=asked]');
              await has(asked, /Asked Ben Cole/u);
              assert.match(
                await asked.innerText(),
                /How many percent up shall the barrels go\?/u,
              );
              await has(panel, /Waits for Ben Cole/u);
              // The list of the job was never read by a query of its own, and
              // its field is called as this company calls it: he is told
              // neither what it was about nor the amount.
              const refused = answers.filter((one) =>
                one.includes('not asked'),
              );
              assert.ok(
                refused.some((one) =>
                  /Ben Cole may not see “100\.00 CAD” \(Prix\)/u.test(one),
                ),
                refused.join('\n'),
              );
              assert.ok(
                refused.some((one) =>
                  /which you have looked at: [^.]*Barrels/u.test(one),
                ),
                refused.join('\n'),
              );
            },
          );

          await part(
            'the colleague reads the question alone, answers it by the form, and sees nothing else',
            async () => {
              await go(ben, asks.path(COMPANY));
              await has(
                ben.locator('main'),
                /How many percent up shall the barrels go\?/u,
              );
              await ben.getByRole('button', { name: 'Answer' }).first().click();
              const form = ben.locator('[data-step-ask]');
              await form.waitFor();
              const box = form
                .locator('[data-asks] input:not([type=hidden])')
                .first();
              await box.fill('10');
              await form.getByRole('button', { name: 'Review' }).click();
              await ben.locator('[data-step-review] button').click();
              await ben.locator('[data-step-done]').first().waitFor();
              const seen = await ben.content();
              assert.ok(
                !seen.includes('raise the barrels') && !seen.includes('100.00'),
              );
              await go(ben, cellarPage(COMPANY));
              await ben.locator('[data-side-toggle]').click();
              for (const where of [side(ben), ben.locator('main')]) {
                await has(where, /./u);
                assert.doesNotMatch(
                  await where.innerText(),
                  /raise the barrels|percent up|Barrel \d/u,
                );
              }
              assert.deepEqual(
                await as('buyer', (view) => bulkJobs.mine(view, COMPANY)),
                [],
              );
            },
          );

          await part(
            'it goes on with the answer after a yes, is stopped in the middle, and undone',
            async () => {
              const panel = side(ana);
              const answer = panel.locator('[data-live-asked=askEnd]');
              await has(answer, /Answer of Ben Cole[\s\S]*10/u);
              const cards = panel.locator('[data-live-plan]');
              const yes = async () => {
                const press = panel
                  .getByRole('button', { name: 'Yes, do it' })
                  .last();
                await press.waitFor();
                await press.click();
              };
              // Half of its records are in other hands, so it is in the middle for
              // as long as that is wanted, on a machine of any speed.
              // The new card, not the settled one above it: with the records in
              // other hands already, the new one could not come.
              await panel
                .locator('[data-live-yes]:not([disabled])')
                .last()
                .waitFor();
              const hands = await w.pool.connect();
              try {
                await hands.query('BEGIN');
                const { rowCount: kept } = await hands.query(
                  `SELECT FROM platform.bulk_job_records WHERE ordinal>=$1 AND job_id=
                     (SELECT job_id FROM platform.bulk_jobs ORDER BY made_at DESC LIMIT 1) FOR UPDATE`,
                  [
                    (
                      await hands.query<{ at: number }>(
                        `SELECT min(ordinal)::int+$1::int AS at FROM platform.bulk_job_records WHERE job_id=
                           (SELECT job_id FROM platform.bulk_jobs ORDER BY made_at DESC LIMIT 1)`,
                        [MANY / 2],
                      )
                    ).rows[0]!.at,
                  ],
                );
                assert.equal(kept, MANY / 2);
                await yes();
                const stands = async (state: string, done: number) => {
                  for (let tries = 0; ; tries += 1) {
                    const now = (await jobs()).at(-1)!;
                    if (now.state === state && now.done === done) break;
                    assert.ok(tries < 2_000, JSON.stringify(await jobs()));
                    await new Promise((wait) => setTimeout(wait, 10));
                  }
                };
                await stands('running', MANY / 2);
                await panel
                  .locator('[data-live-part=talk]')
                  .getByRole('button', { name: 'Stop', exact: true })
                  .click();
                await stands('stopped', MANY / 2);
              } finally {
                await hands.query('ROLLBACK');
                hands.release();
              }
              assert.deepEqual(await prices(), {
                100: MANY / 2,
                110: MANY / 2,
              });

              const before = await cards.count();
              await say(panel, 'undo that');
              // Many at once again, so the company is asked again.
              await cards.nth(before).waitFor();
              await yes();
              await has(panel, /Undone:/u);
              assert.deepEqual(await prices(), { 100: MANY });
              assert.deepEqual(
                (await jobs())
                  .slice(-2)
                  .map(({ state, done }) => [state, done]),
                [
                  ['stopped', MANY / 2],
                  ['done', MANY / 2],
                ],
              );

              // The same talk on a page of the company, with the same cards.
              await go(ana, cellarPage(COMPANY));
              const page = ana.locator('main');
              await page
                .locator('[data-live-part=standing] .live-chat')
                .first()
                .click();
              await has(
                page.locator('[data-live-asked=asked]'),
                /Asked Ben Cole/u,
              );
              await has(
                page.locator('[data-live-asked=askEnd]'),
                /Answer of Ben Cole/u,
              );
            },
          );

          await part(
            'the same change by a button of the list means what the list shows: narrowed by a bar, and beside a page of the company',
            async () => {
              const read = async (where: Locator | FrameLocator) => {
                await where.getByLabel('Prix: how').selectOption('percentUp');
                await where.getByLabel('Prix', { exact: true }).fill('10');
                await where
                  .getByRole('button', { name: 'Read what will happen' })
                  .click();
              };
              // As a pressed bar narrows it: only the eight of oak are meant.
              const list = new URLSearchParams({
                surface: `${N}surface.${BARRELS}_list`,
                [`${N}parameter.${BARRELS}_list_legal_entity_scope`]: COMPANY,
                is: `${WOOD}~${N}option.${BARRELS}_wood_oak`,
              });
              await go(ana, `/?${list.toString()}`);
              const main = ana.locator('main');
              await main.locator('.record-selector__input').first().check();
              await main
                .getByRole('button', { name: 'Reprice: all 8 that match' })
                .click();
              await read(main);
              await has(main, /8 records of 8 will change/u);
              await main
                .getByRole('button', { name: 'Confirm: Reprice, 8 records' })
                .click();
              for (let tries = 0; ; tries += 1) {
                if ((await jobs()).at(-1)!.state === 'done') break;
                assert.ok(tries < 2_000, JSON.stringify(await jobs()));
                await new Promise((done) => setTimeout(done, 10));
              }
              assert.deepEqual(await prices(), { 100: MANY - 8, 110: 8 });
              // From the page of the company it opens beside that page.
              await go(ana, cellarPage(COMPANY));
              await main.locator('.record-selector__input').first().check();
              await main
                .getByRole('button', {
                  name: `Reprice: all ${String(MANY)} that match`,
                })
                .click();
              const beside = ana.frameLocator(
                '[data-own-panel] iframe:not([data-own-coming])',
              );
              await read(beside);
              await beside
                .getByText(
                  `${String(MANY)} records of ${String(MANY)} will change`,
                )
                .waitFor();
              assert.ok(ana.url().includes('own='), ana.url());
              assert.deepEqual(await prices(), { 100: MANY - 8, 110: 8 });
            },
          );

          await part('the second company sees nothing of it', async () => {
            await go(ana, cellarPage(second));
            // The record beside the page had taken the place of the panel.
            if (!(await side(ana).isVisible()))
              await ana.locator('[data-side-toggle]').click();
            for (const where of [side(ana), ana.locator('main')]) {
              await has(where, /Abroad/u);
              await has(where, /Cha[tT]/iu);
              assert.doesNotMatch(
                await where.innerText(),
                /raise the barrels|Ben Cole|Barrel \d/u,
              );
            }
            assert.deepEqual(
              await as('manager', (view) => bulkJobs.mine(view, second)),
              [],
            );
            const { rows } = await w.pool.query<{ company: string }>(
              `SELECT DISTINCT company_id AS company FROM platform.agent_runs
               UNION SELECT company_id FROM platform.bulk_jobs
               UNION SELECT company_id FROM platform.agent_limits
               UNION SELECT company_id FROM platform.workflow_proposals`,
            );
            assert.deepEqual(rows, [{ company: COMPANY }]);
            assert.deepEqual(faults, []);
          });
        } finally {
          await browser.close();
        }
      },
      { assistantModel: () => Promise.resolve(model) },
    );
  },
);
