// postgres-suite: postgres-775 (estimate 57 s)
/**
 * OUTSIDE-1-B2, what “Try it” says of a price and what it does not: to whom, in
 * whose company, for how many, and why there is none. The figures here are
 * worked out by hand; `try-it-price-bills` holds random ones beside the bills.
 * Record types are made up here and named by no code.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import test from 'node:test';

import pg from 'pg';

import { registerEngineSourceProvider } from '../../packages/canonical-model/src/engine-sources.js';
import { ownPagesOf } from '../../packages/canonical-model/src/own-page.js';
import { TIME_WHYS } from '../../packages/canonical-model/src/time-price-question.js';
import { registerEngineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { timePriceAnswer } from '../../packages/postgres-provider/src/time-price-question-read.js';
import { registeredSemanticQueryFromPinnedView } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { permissionGrant } from '../helpers/charge-so-far-reads.js';
import { clicksOn } from '../helpers/happened-world.js';
import { publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  DAY,
  HOUR,
  UNITS,
  withHires,
} from '../helpers/rate-hires.js';
import {
  askerOf,
  BABBLES,
  babbler,
  babblerSays,
  buyer,
  lineFor,
  linesOf,
  manager,
  pagesThatAsk,
  publishAll,
  questionOf,
  saidOf,
  SAYS,
} from '../helpers/try-price-world.js';

// A made-up engine that says more than it may.
registerEngineSourceProvider(babbler);
registerEngineSourceReader(babbler);

const N = 'northstar.app:';
const base = {
  schedule: 'end',
  units: ['day', 'week'],
  prices: ['100', '400'],
} as const;
const OUT = {
  ...base,
  local: 'custom_ambits',
  label: 'Ambits',
  tools: 'Ambs',
  rule: 'Rule of ambits',
} as const;
const AGREED = {
  ...base,
  local: 'custom_brocks',
  label: 'Brocks',
  tools: 'Brocs',
  rule: 'Rule of brocks',
  agreed: true,
} as const;
const BY_THING = {
  ...base,
  local: 'custom_cavils',
  label: 'Cavils',
  tools: 'Cavs',
  rule: 'Rule of cavils',
  kinds: 'Cavsorts',
} as const;
const TYPES = [OUT, AGREED, BY_THING];
const FROM = '2026-06-01T09:00';
const line = (days: number, many?: string, from = FROM) =>
  lineFor(from, days * DAY, many);
const none = (why: keyof typeof TIME_WHYS) =>
  `${SAYS.unsure} | ${TIME_WHYS[why]}`;
const cad = (amount: string) => `CAD ${amount} before tax`;

test(
  'OUTSIDE-1-B2: what the time comes to, for whom, and why not',
  { timeout: 1_200_000 },
  (t) =>
    withHires(
      'try-price',
      TYPES,
      false,
      async (w) => {
        const ask = askerOf(w);
        /** One who holds the everyday role alone. */
        const everyday = askerOf(w, buyer);
        const { pool, app } = w;
        await t.test(
          'no price is published: a reason, never 0.00',
          async () => {
            const shown = await ask(AGREED, [line(2)]);
            assert.deepEqual(linesOf(shown), [none('noPrice')]);
            assert.doesNotMatch(JSON.stringify(shown), /0\.00|CAD/u);
          },
        );
        await publishAll(w, [
          ...TYPES.map((one) => [one, one.rule, one.prices] as const),
          [UNITS, 'Unit rates', ['10', '100', '1000', '400']],
        ]);

        await t.test(
          'each line for itself, its currency, before tax, and the total',
          async () => {
            const shown = await ask(AGREED, [line(2), line(8), line(2)]);
            // Two alike are two amounts, and never one for both.
            assert.deepEqual(linesOf(shown), [
              cad('200.00'),
              cad('500.00'),
              cad('200.00'),
            ]);
            assert.equal(saidOf(shown).total, `Total: ${cad('900.00')}`);
            // One line needs no total.
            assert.equal(saidOf(await ask(AGREED, [line(2)])).total, undefined);
            assert.match(shown!.about, /Without a customer it is the price/u);
          },
        );
        await t.test(
          'the time that was asked, from its own start',
          async () => {
            // Prices since 2024: a time before has none, and is not guessed.
            assert.deepEqual(
              linesOf(await ask(AGREED, [line(2, '', '2023-06-01T09:00')])),
              [none('noPrice')],
            );
            assert.deepEqual(linesOf(await ask(OUT, [line(1.5)])), [
              cad('200.00'),
            ]);
          },
        );
        await t.test(
          'a line without an amount: no total of the rest',
          async () => {
            const shown = await ask(AGREED, [
              line(2),
              line(2, '', '2023-06-01T09:00'),
            ]);
            assert.deepEqual(linesOf(shown), [cad('200.00'), none('noPrice')]);
            assert.equal(
              saidOf(shown).total,
              'There is no total, because one line has no amount.',
            );
          },
        );
        await t.test('how many, only where the rule counts them', async () => {
          assert.deepEqual(linesOf(await ask(UNITS, [line(2, '3')])), [
            cad('600.00'),
          ]);
          for (const type of [AGREED, OUT]) {
            assert.deepEqual(
              linesOf(await ask(type, [line(2, '3'), line(2, '1')])),
              [none('forOne'), cad('200.00')],
              type.label,
            );
          }
          // No record of theirs could hold it, so no bill could ever say it.
          assert.deepEqual(
            linesOf(await ask(UNITS, [line(2, '2.123456789')])),
            [none('tooFine')],
          );
          // Above the highest number of the page nobody is asked, and it says so:
          // else it reads like a price that cannot be told.
          assert.deepEqual(
            linesOf(await ask(UNITS, [line(2, '4')], { most: 3 })),
            [`${SAYS.unsure} | That is more than may be asked here at once.`],
            'above the highest number the page gives no reason',
          );
        });
        await t.test('a day of 23 hours is one day', async () => {
          // Two days and an hour by the wall, over the start of summer time: a
          // third day has begun, though only 48 hours went by.
          assert.deepEqual(
            linesOf(await ask(OUT, [['2026-03-07T09:00', '2026-03-09T10:00']])),
            [cad('300.00')],
          );
        });
        await t.test(
          'priced by what is taken: that is asked first, and no figure without it',
          async () => {
            const shown = await ask(BY_THING, [line(2)]);
            assert.equal(shown!.problem?.at, 'lines.0.thing');
            assert.equal(shown!.said, undefined);
            assert.doesNotMatch(JSON.stringify(shown), /CAD|0\.00/u);
          },
        );
        await t.test('turned dates and a time without end', async () => {
          assert.deepEqual(
            linesOf(
              await ask(AGREED, [
                [FROM, FROM],
                [FROM, '2026-05-01T09:00'],
                [FROM, '2126-05-01T09:00'],
              ]),
            ),
            [none('turned'), none('turned'), none('tooLong')],
          );
        });
        await t.test(
          'the price of a customer is told for that customer alone, and one who is not there is not told apart',
          async () => {
            const customer = await w.customer('Vellum Ltd');
            const on = await w.hire(AGREED, FROM, 2, customer);
            const shown = await w.review(
              on,
              ['70', '300'],
              'own',
              '2024-01-01',
            );
            const done = await on.post(
              controls(shown.html, 'confirmationGrant'),
            );
            assert.equal(done.status, 303);
            await publishedEarlier(w, '2024-01-01');
            const two = async (customer = '') =>
              linesOf(await ask(AGREED, [line(2)], { customer }));
            assert.deepEqual(await two(customer), [cad('140.00')]);
            // BATCH-298: typed in capitals into an address it is no choice, and
            // never the price for everyone under the name of that customer.
            const typed = await ask(AGREED, [line(2)], {
              customer: customer.toUpperCase(),
            });
            assert.deepEqual(
              [typed?.said, typed?.problem?.at],
              [undefined, 'customer'],
              'a customer in capitals got the price of everyone',
            );
            assert.deepEqual(await two(), [cad('200.00')]);
            assert.deepEqual(await two(await w.customer('Other Ltd')), [
              cad('200.00'),
            ]);
            // Nobody is told a price for one they may not read, or that is not.
            const nobody = randomUUID();
            const bare = async (customer: string) => {
              const { at, ...said } = saidOf(
                await everyday(AGREED, [line(2)], { customer }),
              );
              assert.ok(at);
              return JSON.stringify(said);
            };
            assert.deepEqual(await two(nobody), [SAYS.unsure]);
            const at = await scope();
            const seen = await bare(nobody);
            await permissionGrant(at, 'party_read', true);
            try {
              assert.equal(await bare(customer), seen);
            } finally {
              await permissionGrant(at, 'party_read', false);
            }
          },
        );
        await t.test(
          'without one of its rights nobody meets the question',
          async () => {
            const at = await scope();
            const permissions = await app.runtime.entry.run(buyer, (view) =>
              Promise.resolve(
                [
                  ...view.engines!.questions!.find(
                    ({ questionId }) => questionId === questionOf(OUT),
                  )!.rests.readQueryIds!,
                ].map(
                  (id) =>
                    registeredSemanticQueryFromPinnedView(view, id)!
                      .permissionId,
                ),
              ),
            );
            assert.ok(permissions.length >= 3, permissions.join());
            for (const permission of new Set(permissions)) {
              const local = permission.split(':permission.')[1]!;
              await permissionGrant(at, local, true);
              try {
                assert.equal(await everyday(OUT, [line(2)]), null, local);
              } finally {
                await permissionGrant(at, local, false);
              }
            }
            assert.deepEqual(linesOf(await everyday(OUT, [line(2)])), [
              cad('200.00'),
            ]);
          },
        );
        await t.test(
          'another company has its own prices, and none here',
          async () => {
            const other = randomUUID();
            const made = await w.world.invoke('legal_entity_create', {
              recordId: other,
              values: {
                [`${N}field.legal_entity_code`]: 'TP-B',
                [`${N}field.legal_entity_name`]: 'Company B',
                [`${N}field.legal_entity_is_default`]: false,
                [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
              },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            const there = await ask(AGREED, [line(2)], { company: other });
            // The ordinary chooser carries opaque record IDs, which may
            // randomly contain these digits. Keep every other returned word
            // and value in the no-price assertion, excluding only those IDs
            // and the volatile timestamp of this very answer.
            const said = saidOf(there);
            const noPrice = JSON.stringify(there, (key, value) => {
              if (
                key === 'id' &&
                typeof value === 'string' &&
                /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(value)
              )
                return '[record identifier]';
              if (key === 'at' && value === said.at) return '[answer time]';
              return value;
            });
            assert.doesNotMatch(noPrice, /CAD|200/u);
            assert.equal(said.total, undefined);
            assert.match(
              linesOf(there)[0]!,
              new RegExp(`^${SAYS.unsure}`, 'u'),
            );
          },
        );
        await t.test(
          'an engine says an amount and nothing beside it: its own words, a number alone and a wrong one never leave',
          async () => {
            for (const said of [
              BABBLES,
              { why: BABBLES },
              { amount: BABBLES, currency: 'CAD' },
              { amount: '12.00', currency: BABBLES },
              { amount: '12' },
              { amount: '-5.00', currency: 'CAD' },
              'yes',
              null,
            ]) {
              babblerSays.line = said;
              const shown = await ask({ local: 'babbler' }, [line(1)]);
              assert.deepEqual(linesOf(shown), [SAYS.unsure]);
              assert.doesNotMatch(JSON.stringify(shown), /4711|Secret/u);
            }
            babblerSays.line = {
              amount: '12.00',
              currency: 'CAD',
              also: [BABBLES, 'so'],
              stock: BABBLES,
            };
            const shown = await ask({ local: 'babbler' }, [line(1)]);
            assert.deepEqual(linesOf(shown), ['CAD 12.00 made up | It is so.']);
            assert.doesNotMatch(JSON.stringify(shown), /4711|Secret/u);
            // Two currencies are never one sum.
            babblerSays.line = (at: number) => ({
              amount: '12.00',
              currency: at ? 'USD' : 'CAD',
            });
            const two = await ask({ local: 'babbler' }, [line(1), line(1)]);
            assert.equal(
              saidOf(two).total,
              'There is no total, because the amounts are in two currencies.',
            );
          },
        );
        await t.test(
          'asking twice is the same, and nothing is written',
          async () => {
            const written = async () => {
              const { rows } = await pool.query<{ name: string }>(
                `SELECT c.relname AS name FROM pg_class c
                WHERE c.relnamespace='platform'::regnamespace AND c.relkind='r'
                  AND c.relname ~ '^(billing_|booking_|open_item|ledger_|record_|semantic_operation|trust_business|trust_outbox)' ORDER BY 1`,
              );
              assert.ok(rows.length > 20);
              return (
                await pool.query<{ said: string }>(
                  `SELECT concat_ws(',',${rows.map(({ name }) => `(SELECT count(*) || ' ' || coalesce(max(xmin::text::bigint),0) FROM platform.${name})`).join(',')}) AS said`,
                )
              ).rows[0]!.said;
            };
            const before = await written();
            const said = async () => {
              const { at, ...rest } = saidOf(
                await ask(OUT, [line(3), line(17), line(2, '4')]),
              );
              assert.ok(at);
              return rest;
            };
            assert.deepEqual(await said(), await said());
            assert.equal(await written(), before);
          },
        );
        await t.test('25 lines at once, and how long they take', async () => {
          const lines = Array.from({ length: 25 }, (_, at) =>
            lineFor(FROM, (at + 1) * 17 * HOUR),
          );
          await ask(OUT, lines);
          const from = performance.now();
          const shown = await ask(OUT, lines);
          t.diagnostic(`25 lines: ${(performance.now() - from).toFixed(0)} ms`);
          assert.ok(linesOf(shown).every((one) => /^CAD /u.test(one)));
          assert.match(saidOf(shown).total!, /^Total: CAD /u);
        });
        await t.test(
          '25 lines of five years: others are served between two lines, and what is not begun in time says so',
          async () => {
            // Prices since 2024, by the hour, day, week and month.
            const years = Array.from({ length: 25 }, (_, at) =>
              lineFor('2024-02-01T09:00', (1800 - at) * DAY + 5 * HOUR),
            );
            const waits = monitorEventLoopDelay({ resolution: 5 });
            waits.enable();
            const from = performance.now();
            const shown = await ask(UNITS, years);
            const took = performance.now() - from;
            waits.disable();
            t.diagnostic(
              `25 lines of five years: ${took.toFixed(0)} ms, others wait ${(waits.max / 1e6).toFixed(0)} ms at most`,
            );
            for (const one of linesOf(shown))
              assert.match(one, /^CAD |It took too long/u);
            // A clock that is late as soon as one line is worked out.
            const { host, port, database } = pool.options;
            const runtime = new pg.Pool({
              host,
              port,
              database,
              user: 'north_star_runtime',
              max: 2,
            });
            try {
              const answer = (days: readonly number[], now: () => number) =>
                app.runtime.entry.run(manager, (view) =>
                  timePriceAnswer(
                    {
                      view,
                      company: COMPANY,
                      pool: runtime,
                    } as Parameters<typeof timePriceAnswer>[0],
                    questionOf(UNITS),
                    {
                      once: {},
                      lines: days.map((days) => ({
                        from: '2026-06-01T15:00:00.000Z',
                        until: `2026-06-0${String(1 + days)}T15:00:00.000Z`,
                      })),
                      zone: 'America/Edmonton',
                    },
                    now,
                  ),
                );
              let clock = 0;
              const told = await answer([1, 2, 3], () => (clock += 3000));
              assert.deepEqual(told, {
                lines: [
                  { amount: '100.00', currency: 'CAD' },
                  { why: 'later' },
                  { why: 'later' },
                ],
              });
              // Whatever waits is served between any two lines: the clock is read
              // once for each, and never twice in one round of the program.
              let round = 0;
              let counting = true;
              const count = () => {
                round += 1;
                if (counting) setImmediate(count);
              };
              setImmediate(count);
              const rounds: number[] = [];
              await answer([1, 2, 3, 4, 5, 6], () => rounds.push(round) * 0);
              counting = false;
              assert.equal(rounds.length, 6);
              assert.equal(
                new Set(rounds.slice(1)).size,
                5,
                `lines worked out in one round: ${rounds.join()}`,
              );
            } finally {
              await runtime.end();
            }
          },
        );
        await t.test('on the page, by clicking', async () => {
          const clicks = await clicksOn(app.baseUrl);
          try {
            const { page } = clicks;
            page.setDefaultTimeout(20_000);
            const { own, principal, role, tenant, environment } =
              await app.runtime.entry.run(manager, (view) => {
                const [page] = ownPagesOf(view.projections.surface.payload);
                return Promise.resolve({
                  own: page!.pageId,
                  role: page!.roles[0]!,
                  principal: view.principalId,
                  tenant: view.tenantId,
                  environment: view.environmentId,
                });
              });
            // The page is for a role of the company: this person holds it, with no right.
            const held = randomUUID();
            await pool.query(
              `INSERT INTO platform.current_policy_roles (tenant_id,environment_id,role_id,role_key)
               VALUES ($1,$2,$3::uuid,'staff-business:' || $4 || ':' || $3::text)`,
              [tenant, environment, held, role],
            );
            await pool.query(
              `INSERT INTO platform.current_policy_memberships (tenant_id,environment_id,membership_id,principal_id,role_id)
               VALUES ($1,$2,gen_random_uuid(),$3,$4)`,
              [tenant, environment, principal, held],
            );
            await page.goto(
              `${app.baseUrl}/?${new URLSearchParams({ own, company: COMPANY }).toString()}`,
            );
            const part = page
              .locator('[data-own-try]')
              .filter({ hasText: 'What the time comes to: Brocks' });
            await part.getByLabel(/^From, line 1/u).fill('2026-06-01T09:00');
            await part.getByLabel(/^Until, line 1/u).fill('2026-06-03T09:00');
            await part.getByRole('button', { name: 'Ask' }).click();
            const answers = part.locator('[data-try-answer]');
            await answers.first().waitFor();
            assert.match(
              await answers.first().innerText(),
              /^CAD 200\.00 before tax/u,
            );
            await part.getByLabel(/^From, line 2/u).fill('2026-06-01T09:00');
            await part.getByLabel(/^Until, line 2/u).fill('2026-06-09T09:00');
            await part.getByLabel('How many, line 2').fill('2');
            await part.getByRole('button', { name: 'Ask' }).click();
            await answers.nth(1).waitFor();
            assert.match(
              await answers.nth(1).innerText(),
              /Ring the yard[\s\S]*told for one only/u,
            );
            assert.match(
              await part.locator('[data-try-total]').innerText(),
              /one line has no amount/u,
            );
            if (process.env.TRY_PRICE_PICTURE) {
              await page.screenshot({
                path: process.env.TRY_PRICE_PICTURE,
                fullPage: true,
              });
              // How long the page takes, for the record.
              const asked = page.url();
              for (const [name, url] of [
                ['not asked', asked.split('&try.')[0]!],
                ['two lines asked', asked],
              ] as const) {
                const took: number[] = [];
                for (let k = 0; k < 11; k += 1) {
                  const from = performance.now();
                  await (
                    await fetch(url, {
                      headers: { cookie: 'northstar-demo-actor=manager' },
                    })
                  ).text();
                  if (k) took.push(performance.now() - from);
                }
                took.sort((a, b) => a - b);
                t.diagnostic(
                  `${name}: ${took[5]!.toFixed(0)}, at most ${took[9]!.toFixed(0)} ms`,
                );
              }
            }
          } catch (error) {
            t.diagnostic(
              (await clicks.page.locator('body').innerText()).slice(0, 900),
            );
            throw error;
          } finally {
            await clicks.close();
          }
        });

        async function scope() {
          return app.runtime.entry.run(buyer, (view) =>
            Promise.resolve({
              pool,
              tenant: view.tenantId,
              environment: view.environmentId,
            } as never),
          );
        }
      },
      {
        installed: true,
        last: pagesThatAsk([...TYPES, UNITS, { local: 'babbler' }]),
      },
    ),
);
