// postgres-suite: postgres-231 (estimate 205 s)
/**
 * RATE-CARD-1 on PostgreSQL: a record type and a price rule with hourly,
 * daily, weekly and monthly prices, drafted as the owner's two forms draft
 * them, priced on the record's page, billed for the time between hand-over
 * and return, and explained by the rates the engine used. Every figure is
 * exact; each assertion message names the silent harm it stands against.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { resolveTypedEntry } from '../../packages/canonical-model/src/date-time-field.js';
import {
  applyCustomizationPatches,
  draftBookedRecord,
  draftPriceRule,
  pricePlan,
  type CustomizationPatch,
  type PriceRuleChoice,
  type TimePriceUnit,
} from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const ZONE = 'America/Edmonton';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const RATES = ['25', '100', '400', '1000'];
const FOUR = {
  units: ['hour', 'day', 'week', 'month'],
  prices: RATES,
} as const;
/** Billed once at the end, and every seven days; both on the time out. Then
 * two sets without a month price: at the end, and every 28 days. */
const TYPES = [
  {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'end',
    rule: 'Time rates',
    ...FOUR,
  },
  {
    local: 'custom_long_hires',
    label: 'Long hires',
    tools: 'Machines',
    schedule: 'days7',
    rule: 'Weekly billing',
    ...FOUR,
  },
  {
    local: 'custom_week_hires',
    label: 'Week hires',
    tools: 'Lifts',
    schedule: 'end',
    rule: 'Day and week',
    units: ['day', 'week'],
    prices: ['100', '400'],
  },
  {
    local: 'custom_period_hires',
    label: 'Period hires',
    tools: 'Pumps',
    schedule: 'days28',
    rule: 'Four weeks',
    units: ['day', 'week', 'fourWeek'],
    prices: ['100', '400', '900'],
  },
] as const;
/** Billed for its agreed time, times the units it states. */
const UNITS = { local: 'custom_unit_orders', tools: '' } as const;
type HireType = (typeof TYPES)[number] | typeof UNITS;
const [AT_END, WEEKLY, WEEKS, PERIODS] = TYPES;
const slotOf = (type: HireType) => type.tools.toLowerCase();

const words = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;|&#34;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/\s+/gu, ' ');
const controls = (html: string, ...markers: readonly string[]) => {
  const form = [...html.matchAll(/<form[\s\S]*?<\/form>/gu)]
    .map((m) => m[0])
    .find((f) => markers.every((marker) => f.includes(marker)));
  assert.ok(
    form,
    `no form with ${markers.join()}: ${words(html).slice(0, 1500)}`,
  );
  return Object.fromEntries(
    [...form.matchAll(/<input[^>]*name="([^"]+)"[^>]*>/gu)].map((m) => [
      m[1]!,
      /value="([^"]*)"/u.exec(m[0])?.[1]?.replace(/&quot;/gu, '"') ?? '',
    ]),
  );
};
const instant = (civil: string) => {
  const read = resolveTypedEntry(civil, ZONE);
  assert.ok(read.status === 'resolved', civil);
  return Date.parse(read.instant);
};
/** The wall clock of the zone, `ms` after a wall-clock time. */
const after = (civil: string, ms: number) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(instant(civil) + ms))
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

test(
  'RATE-CARD-1: hourly, daily, weekly and monthly prices in one rule: the cheapest is charged, once, and the reason is the engine’s own',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'rate-card',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'rate-card',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          // The two forms' own drafts, for two record types, in one change.
          let authored = JSON.parse(
            readFileSync('apps/web/release/app.authored.json', 'utf8'),
          ) as Row;
          const members: CustomizationPatch[] = [];
          const add = (change: CustomizationPatch) => {
            const applied = applyCustomizationPatches(
              authored,
              [change],
              undefined,
              true,
            );
            assert.ok(applied.status === 'applied', JSON.stringify(applied));
            authored = applied.authored as Row;
            members.push(
              ...(change.kind === 'changeSet' ? change.patches : [change]),
            );
          };
          for (const type of TYPES) {
            add(
              draftBookedRecord(authored, {
                label: type.label,
                customer: { target: NS + 'entity.party', label: 'Customer' },
                booked: { newLabel: type.tools },
              }),
            );
            const rule: PriceRuleChoice = {
              record: `${NS}entity.${type.local}`,
              name: type.rule,
              unit: type.units[0],
              also: type.units.slice(1) as TimePriceUnit[],
              schedule: type.schedule,
              currency: 'CAD',
              customer: `${NS}relation.${type.local}_customer`,
              currencyField: `${NS}field.${type.local}_currency`,
              start: `${NS}field.${type.local}_starts_at`,
              end: `${NS}field.${type.local}_ends_at`,
              zone: ZONE,
              slot: `${NS}slot.${type.local}_${slotOf(type)}`,
              early: 'actualEnd',
              invoice:
                type === AT_END
                  ? { newLabel: 'Hire invoice', prefix: 'HI' }
                  : { target: NS + 'entity.custom_hire_invoice' },
            };
            add(draftPriceRule(authored, rule));
          }
          const units = (kind: string, local: string) =>
            `${NS}${kind}.${UNITS.local}_${local}`;
          add({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Unit orders',
                companyOwnership: 'entityOwned',
                fields: [
                  { label: 'Name', type: 'text', required: true },
                  { label: 'Currency', type: 'currency', required: true },
                  { label: 'Units', type: 'number', required: true },
                ],
              },
              {
                kind: 'addLink',
                entity: `${NS}entity.${UNITS.local}`,
                label: 'Customer',
                target: NS + 'entity.party',
                required: true,
              },
              ...['Starts at', 'Ends at'].map((label) => ({
                kind: 'addDateTimeField',
                schemaVersion: 'northstar.date-time-field/v1',
                target: {
                  kind: 'tenantRecordType',
                  recordTypeId: `${NS}entity.${UNITS.local}`,
                },
                fieldId: units(
                  'field',
                  label === 'Starts at' ? 'starts_at' : 'ends_at',
                ),
                label,
                required: true,
                zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
              })),
              {
                kind: 'addRatePlanVersion',
                schemaVersion: 'v6',
                ratePlan: pricePlan({
                  name: 'Unit rates',
                  unit: 'hour',
                  also: ['day', 'week', 'month'],
                  schedule: 'end',
                  currency: 'CAD',
                }),
              },
              {
                kind: 'bindRatePlan',
                schemaVersion: 'v6',
                binding: 'unit_rates',
                plan: { id: 'Unit rates', version: '1' },
                billedType: `${NS}entity.${UNITS.local}`,
                roles: {
                  customer: units('relation', 'customer'),
                  currency: units('field', 'currency'),
                  start: units('field', 'starts_at'),
                  end: units('field', 'ends_at'),
                  quantity: units('field', 'units'),
                  zone: ZONE,
                },
                source: { kind: 'agreedInterval' },
                drafts: {
                  documentType: NS + 'entity.custom_hire_invoice',
                  wordsField: NS + 'field.custom_hire_invoice_lines_item',
                },
              },
            ],
          } as CustomizationPatch);
          const change = await opened.service.draft(
            { kind: 'changeSet', patches: members },
            'visualBuilder',
          );
          assert.ok(change.status === 'drafted', JSON.stringify(change));
          await opened.service.approve(change.patchId);
          assert.equal(
            (await opened.service.activate(change.patchId)).status,
            'activated',
          );
          // Booking's decision clock, held by the test.
          await pool.query(
            'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
          );
          await pool.query(
            'INSERT INTO public.booking_test_clock VALUES (now())',
          );
          await pool.query(
            'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
          );
          const clock = (at: number) =>
            pool.query('UPDATE public.booking_test_clock SET instant=$1', [
              new Date(at).toISOString(),
            ]);
          const world = worldOver(app.runtime, String(connection.database));
          const create = async (
            operation: string,
            input: Record<string, ImmutableJsonValue>,
          ) => {
            const result = await world.invoke(operation, {
              recordId: randomUUID(),
              ...input,
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!.recordId;
          };
          let parties = 0;
          const customer = (name: string) =>
            create('party_create', {
              relations: {},
              values: {
                [`${NS}field.party_number`]: `C-${String(++parties)}`,
                [`${NS}field.party_name`]: name,
              },
            });
          const standard = await customer('Standard customer');

          /** One hire, agreed from a wall-clock time for some days. */
          const hire = async (
            type: HireType,
            starts: string,
            agreedDays: number,
            party = standard,
          ) => {
            const value = (civil: string) => ({
              schemaVersion: 'northstar.date-time-value/v1',
              civil,
              zone: ZONE,
            });
            const ends = after(starts, agreedDays * DAY);
            const recordId = await create(`${type.local}_create`, {
              legalEntityId: COMPANY,
              values: {
                [`${NS}field.${type.local}_name`]: 'Hire',
                [`${NS}field.${type.local}_currency`]: 'CAD',
                [`${NS}field.${type.local}_starts_at`]: value(starts),
                [`${NS}field.${type.local}_ends_at`]: value(ends),
                ...(type === UNITS && {
                  [`${NS}field.${type.local}_units`]: '2',
                }),
              },
              relations: { [`${NS}relation.${type.local}_customer`]: party },
            });
            const url = new URL('/', app.baseUrl);
            url.searchParams.set(
              'surface',
              `${NS}surface.${type.local}_detail`,
            );
            url.searchParams.set('record', recordId);
            url.searchParams.set(
              `${NS}parameter.${type.local}_get_legal_entity_scope`,
              COMPANY,
            );
            const headers = { cookie: 'northstar-demo-actor=manager' };
            const get = async (prices = false) => {
              const at = new URL(url);
              if (prices) at.searchParams.set('prices', '1');
              return (await fetch(at, { headers })).text();
            };
            const post = async (values: Record<string, string>) => {
              const answer = await fetch(url, {
                method: 'POST',
                redirect: 'manual',
                headers: { ...headers, origin: url.origin },
                body: new URLSearchParams(values),
              });
              return { status: answer.status, html: await answer.text() };
            };
            const step = async (verb: string, args: Row) => {
              const result = await world.invoke(
                `${type.local}_${slotOf(type)}_${verb}`,
                {
                  recordId,
                  expectedRevision: (await world.read(type.local, recordId))
                    .revision,
                  arguments: args as never,
                },
              );
              assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
              return result.capabilityResult as {
                bookingId: string;
                revision: number;
              };
            };
            /** One tool out for exactly `length`, and back unless open;
             * handed over `late` after the agreed start. */
            const out = async (
              length: number | null,
              booked = agreedDays,
              late = 0,
            ) => {
              const unit = await create(`custom_${slotOf(type)}_create`, {
                legalEntityId: COMPANY,
                relations: {},
                values: { [`${NS}field.custom_${slotOf(type)}_name`]: 'One' },
              });
              await clock(instant(starts) - HOUR);
              const held = await step('hold', {
                resourceId: unit,
                quantity: '1',
                interval: {
                  kind: 'time',
                  start: starts,
                  end: after(starts, booked * DAY),
                },
              });
              const ref = (b: { bookingId: string; revision: number }) => ({
                bookingId: b.bookingId,
                bookingRevision: b.revision,
              });
              const confirmed = await step('confirm', ref(held));
              await clock(instant(starts) + late);
              const started = await step('start', {
                ...ref(confirmed),
                reason: null,
              });
              if (length === null) return;
              await clock(instant(after(starts, late + length)));
              await step('return', { ...ref(started), reason: null });
            };
            const launch = {
              compositionAction: `${NS}action.${type.local}_billing_generate`,
            };
            /** Generate charges as the page asks for it: seen, then done. */
            const generate = async () => {
              const task = await post(launch);
              const taskToken = /name="taskToken" value="([^"]+)"/u.exec(
                task.html,
              )?.[1];
              assert.ok(taskToken, words(task.html).slice(-900));
              const shown = await post({
                ...launch,
                taskToken,
                taskStage: 'prepare',
              });
              const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
                shown.html,
              )?.[1];
              assert.ok(preparedId, words(shown.html).slice(-900));
              const done = await post({
                ...launch,
                taskToken,
                preparedId,
                taskStage: 'confirm',
              });
              assert.match(words(done.html), /Generate charges: done/u);
              return words(shown.html);
            };
            /** The invoice lines of this hire, in the order drafted. */
            const lines = async () =>
              (
                await pool.query<{ cents: string; line: string }>(
                  `SELECT l.cents::text AS cents, l.line_id::text AS line
                     FROM platform.billing_charge_lines l
                     JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
                    WHERE s.service_record=$1 ORDER BY l.period_start, l.line_id`,
                  [recordId],
                )
              ).rows;
            const reasons = async () => {
              const found = await Promise.all(
                (await lines()).map(({ line }) =>
                  world.read('custom_hire_invoice_lines', line),
                ),
              );
              return found.map(
                (r) => r.values[`${NS}field.custom_hire_invoice_lines_item`],
              );
            };
            return { recordId, get, post, out, generate, lines, reasons };
          };
          type Hire = Awaited<ReturnType<typeof hire>>;
          const review = async (
            on: Hire,
            amounts: readonly string[],
            kind?: 'own',
          ) => {
            const form = controls(
              await on.get(true),
              'name="priceAmount0"',
              ...(kind ? [`name="priceKind" value="${kind}"`] : []),
            );
            return on.post({
              ...form,
              ...Object.fromEntries(
                amounts.map((amount, k) => [`priceAmount${String(k)}`, amount]),
              ),
              priceFrom: '2026-01-01',
            });
          };
          const tables = async () =>
            (
              await pool.query<{ values: Record<string, string> }>(
                `SELECT body->'values' AS values FROM platform.billing_rate_tables
                  WHERE tenant_id=$1 ORDER BY published_at`,
                [app.runtime.identity.tenantId],
              )
            ).rows.map((row) => row.values);
          /** One bill, its amount and the reason on the page and the line. */
          const billed = async (on: Hire, cents: string, reason: string) => {
            const page = words(await on.get());
            assert.ok(
              page.includes(
                `How the part not yet billed is worked out: ${reason}`,
              ),
              `the record does not say: ${reason}\n${page.slice(-2500)}`,
            );
            const shown = await on.generate();
            assert.ok(
              shown.includes(reason),
              `the review names another reason than the charge has: ${shown.slice(-900)}`,
            );
            assert.deepEqual(
              (await on.lines()).map((l) => l.cents),
              [cents],
              'the cheapest combination was not charged',
            );
            assert.deepEqual(await on.reasons(), [reason]);
          };

          const first = await hire(AT_END, '2026-04-01T09:00', 2);
          const firstLong = await hire(WEEKLY, '2026-04-01T09:00', 2);
          const firstWeeks = await hire(WEEKS, '2026-04-01T09:00', 2);
          const firstPeriods = await hire(PERIODS, '2026-04-01T09:00', 2);

          await t.test(
            'all prices are entered, shown and published together; a missing one is refused, a useless one is a warning',
            async () => {
              const missing = await review(first, ['25', '100', '', '1000']);
              assert.equal(missing.status, 422);
              assert.match(words(missing.html), /Enter the price per week/u);
              const useless = await review(first, ['25', '100', '800', '1000']);
              assert.equal(useless.status, 200);
              assert.match(
                words(useless.html),
                /Check the week price: it is never used/u,
              );
              assert.deepEqual(await tables(), [], 'a review published');
              for (const on of [first, firstLong]) {
                const shown = await review(on, RATES);
                assert.match(
                  words(shown.html),
                  /Publish CAD 25\.00 per hour, CAD 100\.00 per day, CAD 400\.00 per week, CAD 1000\.00 per month for/u,
                );
                assert.match(
                  words(shown.html),
                  /3 weeks: monthly rate 1,000\.00, cheaper than 3 x 400\.00\./u,
                );
                const done = await on.post(
                  controls(shown.html, 'confirmationGrant'),
                );
                assert.equal(done.status, 303, words(done.html));
              }
              const set = {
                hour: '25',
                day: '100',
                week: '400',
                month: '1000',
              };
              assert.deepEqual(
                await tables(),
                [set, set],
                'a price of the set was dropped at publishing',
              );
              assert.match(
                words(await first.get(true)),
                /2026-01-01 CAD 25\.00 per hour, CAD 100\.00 per day, CAD 400\.00 per week, CAD 1000\.00 per month/u,
              );
            },
          );

          await t.test(
            'the sets without a month price are published',
            async () => {
              for (const [on, type] of [
                [firstWeeks, WEEKS],
                [firstPeriods, PERIODS],
              ] as const) {
                const shown = await review(on, type.prices);
                const done = await on.post(
                  controls(shown.html, 'confirmationGrant'),
                );
                assert.equal(done.status, 303, words(done.html));
              }
            },
          );

          for (const [name, starts, agreed, length, cents, reason] of [
            [
              'six hours on one day: the day price',
              '2026-04-01T09:00',
              1,
              6 * HOUR,
              '10000',
              '6 hours: daily rate 100.00, cheaper than 6 x 25.00.',
            ],
            [
              'five days: the week price',
              '2026-04-01T09:00',
              5,
              5 * DAY,
              '40000',
              '5 days: weekly rate 400.00, cheaper than 5 x 100.00.',
            ],
            [
              'three weeks billed at the end: the month price',
              '2026-04-01T09:00',
              21,
              21 * DAY,
              '100000',
              '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
            ],
            [
              '38 days from a month of 31: a month and a week',
              '2026-05-04T09:00',
              38,
              38 * DAY,
              '140000',
              '1 month: monthly rate 1,000.00, cheaper than 4 x 400.00 + 3 x 100.00; then 1 week: weekly rate 400.00, cheaper than 7 x 100.00.',
            ],
            [
              'agreed for three weeks, back after two days: two days',
              '2026-04-01T09:00',
              21,
              2 * DAY,
              '20000',
              '2 days: 2 x daily rate 100.00, cheaper than 48 x 25.00.',
            ],
            [
              'agreed for two days, back after nine: the time it was out',
              '2026-04-01T09:00',
              2,
              9 * DAY,
              '60000',
              '9 days: weekly rate 400.00 + 2 x daily rate 100.00, cheaper than 9 x 100.00.',
            ],
          ] as const)
            await t.test(name, async () => {
              const on = await hire(AT_END, starts, agreed);
              await on.out(length);
              await billed(on, cents, reason);
              assert.match(await on.generate(), /Nothing new to charge\./u);
            });

          await t.test(
            'three weeks billed every seven days: 400, 400, then 200, and the last bill says why',
            async () => {
              const on = await hire(WEEKLY, '2026-04-01T09:00', 21);
              await on.out(21 * DAY);
              const told = [
                '1 week: weekly rate 400.00, cheaper than 7 x 100.00.',
                '2 weeks: 2 x weekly rate 400.00, cheaper than 14 x 100.00. 400.00 of it is billed already.',
                '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00. The monthly rate took over: 800.00 is billed already, so this bill is 200.00 instead of 400.00.',
              ];
              // Before any bill the page speaks of bills to come, never of
              // money that is billed; after the first one, of both.
              const page = async () => words(await on.get());
              const before = await page();
              assert.ok(
                before.includes(
                  [
                    told[0],
                    '2 weeks: 2 x weekly rate 400.00, cheaper than 14 x 100.00. 400.00 of it will be on the bills before this one.',
                    '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00. The monthly rate takes over: 800.00 will be on the bills before this one, so this bill will be 200.00 instead of 400.00.',
                  ].join(' '),
                ),
                `the page calls money billed that no invoice holds: ${before.slice(-2500)}`,
              );
              assert.doesNotMatch(
                before,
                /billed already/u,
                'the page calls money billed that no invoice holds',
              );
              for (const [k, reason] of told.entries()) {
                const shown = await on.generate();
                assert.ok(shown.includes(reason), shown.slice(-900));
                if (k === 0)
                  assert.ok(
                    (await page()).includes(
                      '400.00 is billed already and 400.00 will be on the bills before this one, so this bill will be 200.00 instead of 400.00.',
                    ),
                    (await page()).slice(-2500),
                  );
              }
              assert.deepEqual(
                (await on.lines()).map((l) => l.cents),
                ['40000', '40000', '20000'],
                'a week was billed at the week price after the month price was reached',
              );
              assert.deepEqual(await on.reasons(), told);
              assert.match(await on.generate(), /Nothing new to charge\./u);
              assert.equal((await on.lines()).length, 3);
            },
          );

          for (const [days, second] of [
            [
              9,
              [
                '20000',
                '9 days: weekly rate 400.00 + 2 x daily rate 100.00, cheaper than 9 x 100.00. 400.00 of it is billed already.',
              ],
            ],
            [
              10,
              [
                '30000',
                '10 days: weekly rate 400.00 + 3 x daily rate 100.00, cheaper than 10 x 100.00. 400.00 of it is billed already.',
              ],
            ],
          ] as const)
            await t.test(
              `billed every seven days, back after ${String(days)} days: the week took nothing over`,
              async () => {
                const on = await hire(WEEKLY, '2026-04-01T09:00', 21);
                await on.out(days * DAY);
                await on.generate();
                await on.generate();
                assert.deepEqual(
                  (await on.lines()).map((l) => l.cents),
                  ['40000', second[0]],
                );
                assert.deepEqual(await on.reasons(), [
                  '1 week: weekly rate 400.00, cheaper than 7 x 100.00.',
                  second[1],
                ]);
              },
            );

          for (const [type, days, bills, last] of [
            [
              WEEKS,
              35,
              ['200000'],
              '4 weeks: 4 x weekly rate 400.00, cheaper than 28 x 100.00; then 1 week: weekly rate 400.00, cheaper than 7 x 100.00.',
            ],
            [
              PERIODS,
              30,
              ['90000', '20000'],
              '4 weeks: 4-week rate 900.00, cheaper than 4 x 400.00; then 2 days: 2 x daily rate 100.00. 900.00 of it is billed already.',
            ],
            [
              PERIODS,
              56,
              ['90000', '90000'],
              '4 weeks: 4-week rate 900.00, cheaper than 4 x 400.00; then 4 weeks: 4-week rate 900.00, cheaper than 4 x 400.00. 900.00 of it is billed already.',
            ],
          ] as const)
            await t.test(
              `${type.rule}, out ${String(days)} days: no week is cut at the end of a month`,
              async () => {
                const on = await hire(type, '2026-05-04T09:00', days);
                await on.out(days * DAY);
                for (let k = 0; k < bills.length; k++) await on.generate();
                assert.deepEqual(
                  (await on.lines()).map((l) => l.cents),
                  bills,
                  'a cheaper combination of the prices exists',
                );
                assert.equal((await on.reasons()).at(-1), last);
                assert.match(await on.generate(), /Nothing new to charge\./u);
              },
            );

          await t.test(
            'handed over 19 days after the agreed start: the month still ends as agreed, and the bill shows both parts',
            async () => {
              const on = await hire(AT_END, '2026-04-01T09:00', 60);
              await on.out(21 * DAY, 60, 19 * DAY);
              await billed(
                on,
                '150000',
                '11 days: 2 x weekly rate 400.00, cheaper than 11 x 100.00; then 10 days: weekly rate 400.00 + 3 x daily rate 100.00, cheaper than 10 x 100.00.',
              );
            },
          );

          await t.test(
            'a customer’s own set of prices is used whole, for that customer only',
            async () => {
              const own = await customer('Own prices');
              const on = await hire(AT_END, '2026-04-01T09:00', 21, own);
              const shown = await review(on, ['20', '80', '300', '700'], 'own');
              assert.match(
                words(shown.html),
                /With these prices: 3 weeks: monthly rate 700\.00, cheaper than 3 x 300\.00\./u,
              );
              const done = await on.post(
                controls(shown.html, 'confirmationGrant'),
              );
              assert.equal(done.status, 303, words(done.html));
              await on.out(21 * DAY);
              await billed(
                on,
                '70000',
                '3 weeks: monthly rate 700.00, cheaper than 3 x 300.00.',
              );
              const other = await hire(AT_END, '2026-04-01T09:00', 21);
              await other.out(21 * DAY);
              await billed(
                other,
                '100000',
                '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
              );
            },
          );

          await t.test(
            'two units on one record: each at the cheapest price, once',
            async () => {
              const on = await hire(UNITS, '2026-04-01T09:00', 21);
              const shown = await review(on, RATES);
              assert.match(
                words(shown.html),
                /CAD 25\.00 per unit, per hour, CAD 100\.00 per unit, per day/u,
              );
              await on.post(controls(shown.html, 'confirmationGrant'));
              await billed(
                on,
                '200000',
                'For each of 2 units, 3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
              );
              assert.match(await on.generate(), /Nothing new to charge\./u);
            },
          );
          t.diagnostic(
            'database size ' +
              (
                await pool.query<{ size: string }>(
                  'SELECT pg_size_pretty(pg_database_size(current_database())) AS size',
                )
              ).rows[0]!.size,
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
