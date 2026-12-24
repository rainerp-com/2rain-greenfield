/**
 * RATE-CARD-1 and RATE-START-1 on PostgreSQL: record types and price rules
 * with several time prices, drafted as the owner's two forms draft them,
 * priced on the record's page and billed through its Generate charges for the
 * time between hand-over and return. Moved here from rate-card.test.ts.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import type { Pool } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { resolveTypedEntry } from '../../packages/canonical-model/src/date-time-field.js';
import {
  applyCustomizationPatches,
  bookingStatesTargets,
  draftBookedRecord,
  draftBookingStates,
  draftPriceRule,
  draftSettlement,
  pricePlan,
  type CustomizationPatch,
  type EarlyStart,
  type PriceRuleChoice,
  type TimePriceUnit,
} from '../../packages/customization/src/index.js';
import { slotStopMember } from '../../packages/customization/src/booking-slot-stop.js';
import { slotPauseMember } from '../../packages/customization/src/booking-slot-pause.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from './billing-drafts-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const ZONE = 'America/Edmonton';
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const RATES = ['25', '100', '400', '1000'];
export const FOUR = {
  units: ['hour', 'day', 'week', 'month'],
  prices: RATES,
} as const;
/** A record type with its price rule, billed on the time out. */
export interface HireRule {
  readonly local: string;
  readonly label: string;
  readonly tools: string;
  readonly schedule: PriceRuleChoice['schedule'];
  readonly rule: string;
  readonly units: readonly TimePriceUnit[];
  readonly prices: readonly string[];
  /** Month by month from the agreed start, whatever the other rules are. */
  readonly eachPeriod?: boolean;
  /** EARLY-OUT-1: what an early hand-over charges from. */
  readonly earlyStart?: EarlyStart;
  /** Booked only once it is contracted, by a stage of its own. */
  readonly contracted?: boolean;
  /** What an early return bills; the time until the return unless said. */
  readonly early?: PriceRuleChoice['early'];
  /** A second rule of the same record: one amount, due when it is back. */
  readonly fee?: string;
  /** UNIT-EXCHANGE-1: the booked one can be exchanged for another. */
  readonly exchange?: true;
  /** PRICE-KIND-1: a record type of kinds that each booked one links to; the
   * prices of the rule go by the booked one and its kind. */
  readonly kinds?: string;
  /** With it: a price a set leaves out comes from the list. */
  readonly fillGaps?: true;
  /** PAUSE-RENT-1: it is recorded when the booked one does not work. */
  readonly downTime?: true;
  /** PAUSE-RENT-1: and its charge can stop before the return. */
  readonly chargeStop?: true;
  /** FEE-28-1: names of percentages of the time in the same rule. */
  readonly percentages?: readonly string[];
  /** Its price rule goes live in a release of its own, which `remake`
   * rolls back. Never for the first type, whose rule brings the invoice. */
  readonly later?: true;
}
/** Billed for its agreed time, times the units it states. */
export const UNITS = { local: 'custom_unit_orders', tools: '' } as const;
/** PRICE-KIND-1: a visit billed for its agreed hours at the price of its kind
 * of work, a link of the visit itself. */
export const VISITS = { local: 'custom_visits', tools: '' } as const;
type HireType = HireRule | typeof UNITS | typeof VISITS;
const slotOf = (type: HireType) => type.tools.toLowerCase();

export const words = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;|&#34;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/\s+/gu, ' ');
export const controls = (html: string, ...markers: readonly string[]) => {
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

/** `unitRates`: the prices and billing of the rule on Unit orders (else the
 * four prices, billed once). `onTestClock`: a charge review reads the test's
 * clock too, so a hire can be reviewed while it is still out. */
export interface HiresOptions {
  readonly unitRates?: Pick<PriceRuleChoice, 'schedule' | 'unit' | 'also'>;
  readonly onTestClock?: boolean;
  /** PRICE-KIND-1: also `VISITS`. */
  readonly visits?: boolean;
  /** CREDIT-PART-1: also a credit note that takes invoice lines back. */
  readonly credits?: boolean;
}
type Database = Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0];
/** The application with these rules live; `types[0]` brings the invoice.
 * `eachPeriod`: month by month from the agreed start, not one stretch. */
async function openHires(
  { connection, pool }: Database,
  name: string,
  types: readonly HireRule[],
  eachPeriod: boolean,
  { unitRates, onTestClock, credits, visits }: HiresOptions = {},
) {
  const options = {
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: name,
  };
  const app = await startComposedApplication({ ...options, port: 0 });
  const opened = await openCustomizeService(options);

  const close = async () => {
    await opened.close();
    await app.close();
  };
  try {
    // The two forms' own drafts, for two record types, in one change.
    const drafts = (types: readonly HireRule[]) => {
      let authored = JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as Row;
      let members: CustomizationPatch[] = [];
      const later: PriceRuleChoice[] = [];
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
      for (const type of types) {
        const booked = draftBookedRecord(authored, {
          label: type.label,
          customer: { target: NS + 'entity.party', label: 'Customer' },
          booked: { newLabel: type.tools },
          ...(type.exchange && { exchange: true as const }),
        });
        assert.ok(booked.kind === 'changeSet');
        add({
          ...booked,
          patches: [
            ...booked.patches,
            ...(type.downTime
              ? [
                  slotPauseMember(
                    `${NS}slot.${type.local}_${slotOf(type)}`,
                    true,
                  ),
                ]
              : []),
            ...(type.chargeStop
              ? [
                  slotStopMember(
                    `${NS}slot.${type.local}_${slotOf(type)}`,
                    true,
                  ),
                ]
              : []),
          ],
        });
        if (type.kinds)
          add({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: type.kinds,
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
              },
              {
                kind: 'addLink',
                entity: `${NS}entity.custom_${slotOf(type)}`,
                label: 'Kind',
                target: `${NS}entity.custom_${type.kinds.toLowerCase()}`,
              },
            ],
          } as unknown as CustomizationPatch);
        if (type.contracted) {
          add({
            kind: 'declareLifecycle',
            entity: `${NS}entity.${type.local}`,
            initial: 'Quote',
            states: [{ label: 'Quote' }, { label: 'Contracted' }],
            transitions: [
              { label: 'Contract', from: 'Quote', to: 'Contracted' },
            ],
          } as unknown as CustomizationPatch);
          const [limit] = draftBookingStates(bookingStatesTargets(authored), {
            kind: 'limitBookingStates',
            bookingStates: {
              action: 'limit',
              slotId: `${NS}slot.${type.local}_${slotOf(type)}`,
              states: ['Contracted'],
            },
          });
          add(limit!);
        }
        const rule: PriceRuleChoice = {
          record: `${NS}entity.${type.local}`,
          name: type.rule,
          unit: type.units[0]!,
          also: type.units.slice(1),
          eachPeriod: type.eachPeriod ?? eachPeriod,
          schedule: type.schedule,
          currency: 'CAD',
          customer: `${NS}relation.${type.local}_customer`,
          currencyField: `${NS}field.${type.local}_currency`,
          start: `${NS}field.${type.local}_starts_at`,
          end: `${NS}field.${type.local}_ends_at`,
          zone: ZONE,
          slot: `${NS}slot.${type.local}_${slotOf(type)}`,
          early: type.early ?? 'actualEnd',
          ...(type.percentages && { percentages: type.percentages }),
          ...(type.earlyStart && { earlyStart: type.earlyStart }),
          ...(type.kinds && {
            pricedBy: {
              item: { slotId: `${NS}slot.${type.local}_${slotOf(type)}` },
              group: `${NS}relation.custom_${slotOf(type)}_kind`,
            },
            ...(type.fillGaps && { fillGaps: true as const }),
          }),
          invoice:
            type === types[0]
              ? { newLabel: 'Hire invoice', prefix: 'HI' }
              : { target: NS + 'entity.custom_hire_invoice' },
        };
        if (type.later) later.push(rule);
        else add(draftPriceRule(authored, rule));
        if (type.fee)
          add(
            draftPriceRule(authored, {
              ...rule,
              percentages: [],
              name: type.fee,
              unit: 'atStart',
              also: [],
              schedule: 'end',
              early: 'actualEnd',
              invoice: { target: NS + 'entity.custom_hire_invoice' },
            }),
          );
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
              ...unitRates,
              eachPeriod,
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
      if (visits) {
        const entity = `${NS}entity.${VISITS.local}`;
        add({
          kind: 'changeSet',
          patches: [
            {
              kind: 'addRecordType',
              label: 'Work',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
              kind: 'addRecordType',
              label: 'Visits',
              companyOwnership: 'entityOwned',
              fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
              ],
            },
            ...[
              ['Customer', NS + 'entity.party'],
              ['Kind of work', NS + 'entity.custom_work'],
            ].map(([label, target]) => ({
              kind: 'addLink',
              entity,
              label,
              target,
              required: true,
            })),
            ...['starts_at', 'ends_at'].map((local) => ({
              kind: 'addDateTimeField',
              schemaVersion: 'northstar.date-time-field/v1',
              target: { kind: 'tenantRecordType', recordTypeId: entity },
              fieldId: `${NS}field.${VISITS.local}_${local}`,
              label: local === 'starts_at' ? 'Starts at' : 'Ends at',
              required: true,
              zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
            })),
          ],
        } as unknown as CustomizationPatch);
        add(
          draftPriceRule(authored, {
            record: entity,
            name: 'Work rate',
            unit: 'hour',
            schedule: 'end',
            currency: 'CAD',
            customer: `${NS}relation.${VISITS.local}_customer`,
            currencyField: `${NS}field.${VISITS.local}_currency`,
            start: `${NS}field.${VISITS.local}_starts_at`,
            end: `${NS}field.${VISITS.local}_ends_at`,
            zone: ZONE,
            pricedBy: { group: `${NS}relation.${VISITS.local}_kind_of_work` },
            invoice: { target: NS + 'entity.custom_hire_invoice' },
          }),
        );
      }
      if (credits)
        add(
          draftSettlement(authored, 'Hire credit', {
            target: NS + 'entity.custom_hire_invoice',
            applicationLabel: 'Use hire credit',
            prefix: 'HC',
            creditRole: CREDIT_INVOICE_LINES,
          }) as CustomizationPatch,
        );
      const first = members;
      members = [];
      for (const rule of later) add(draftPriceRule(authored, rule));
      return { first, second: members };
    };
    const ship = async (patches: readonly CustomizationPatch[]) => {
      if (!patches.length) return;
      const change = await opened.service.draft(
        { kind: 'changeSet', patches },
        'visualBuilder',
      );
      assert.ok(change.status === 'drafted', JSON.stringify(change));
      await opened.service.approve(change.patchId);
      assert.equal(
        (await opened.service.activate(change.patchId)).status,
        'activated',
      );
    };
    const { first, second } = drafts(types);
    await ship(first);
    await ship(second);
    // Booking's decision clock, held by the test.
    const startClock = async (at: Date) => {
      await pool.query(
        'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
      );
      await pool.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
        at,
      ]);
    };
    await startClock(new Date());
    /** The later rules rolled back and made again under their names. The clock
     * is no table of a release, so it is put away meanwhile. */
    const remake = async (types: readonly HireRule[]) => {
      const { rows } = await pool.query<{ instant: Date }>(
        'SELECT instant FROM public.booking_test_clock',
      );
      await pool.query('DROP TABLE public.booking_test_clock');
      assert.equal((await opened.service.rollback()).status, 'rolledBack');
      await ship(drafts(types).second);
      await startClock(rows[0]!.instant);
    };
    await pool.query(
      'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
    );
    if (onTestClock)
      for (const name of [
        'billing_quote_terms',
        'billing_quote_terms_page',
        'billing_quote_terms_for',
      ]) {
        const { rows } = await pool.query<{ sql: string }>(
          `SELECT pg_get_functiondef(p.oid) AS sql FROM pg_proc p
            WHERE p.pronamespace='platform'::regnamespace AND p.proname=$1`,
          [name],
        );
        assert.equal(rows.length, 1);
        const sql = rows[0]!.sql.replace(
          'statement_timestamp()',
          '(SELECT instant FROM public.booking_test_clock)',
        );
        assert.notEqual(sql, rows[0]!.sql);
        await pool.query(sql);
      }
    if (onTestClock) {
      // An invoice is issued at the test's moment too: the time that had passed
      // by then is what it settled.
      const { rows } = await pool.query<{ sql: string }>(
        "SELECT pg_get_functiondef('platform.open_item_mark_supplied(uuid,uuid,uuid[])'::regprocedure) AS sql",
      );
      const sql = rows[0]!.sql.replace(
        'issued_at = clock_timestamp()',
        'issued_at = (SELECT instant FROM public.booking_test_clock)',
      );
      assert.notEqual(sql, rows[0]!.sql);
      await pool.query(sql);
    }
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
      links: Record<string, string> = {},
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
        relations: {
          [`${NS}relation.${type.local}_customer`]: party,
          ...links,
        },
      });
      if ('contracted' in type && type.contracted) {
        const done = await world.invoke(`${type.local}_action_contract`, {
          recordId,
          expectedRevision: (await world.read(type.local, recordId)).revision,
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      }
      const url = new URL('/', app.baseUrl);
      url.searchParams.set('surface', `${NS}surface.${type.local}_detail`);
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
            expectedRevision: (await world.read(type.local, recordId)).revision,
            arguments: args as never,
          },
        );
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.capabilityResult as {
          bookingId: string;
          revision: number;
        };
      };
      const unit = async (kind = next.kind, name = 'One') =>
        create(`custom_${slotOf(type)}_create`, {
          legalEntityId: COMPANY,
          relations: kind
            ? { [`${NS}relation.custom_${slotOf(type)}_kind`]: kind }
            : {},
          values: { [`${NS}field.custom_${slotOf(type)}_name`]: name },
        });
      /** What is booked, or given in exchange, next: a unit made already, or
       * the kind of a new one; and every one booked. */
      const next: {
        unit?: string;
        kind?: string;
        /** A booking confirmed already, which goes out as it is. */
        booking?: { bookingId: string; revision: number };
      } = {};
      const booked_: string[] = [];
      const ref = (b: { bookingId: string; revision: number }) => ({
        bookingId: b.bookingId,
        bookingRevision: b.revision,
      });
      /** One tool held and confirmed, not handed over yet. */
      const book = async (booked = agreedDays, late = 0) => {
        const resourceId = next.unit ?? (await unit());
        booked_.push(resourceId);
        // A unit goes out within its booking, so an early one is booked early.
        const from = after(starts, Math.min(late, 0));
        await clock(instant(from) - HOUR);
        const held = await step('hold', {
          resourceId,
          quantity: '1',
          interval: {
            kind: 'time',
            start: from,
            end: after(starts, booked * DAY),
          },
        });
        return step('confirm', ref(held));
      };
      /** One tool out for exactly `length`, and back unless open;
       * handed over `late` after the agreed start. */
      const out = async (
        length: number | null,
        booked = agreedDays,
        late = 0,
      ) => {
        const confirmed = next.booking ?? (await book(booked, late));
        await clock(instant(starts) + late);
        let current = await step('start', {
          ...ref(confirmed),
          reason: null,
        });
        const back = async (length: number) => {
          await clock(instant(starts) + late + length);
          await step('return', { ...ref(current), reason: null });
        };
        /** Another one for the one that is out, `length` after the hand-over. */
        const exchange = async (length: number) => {
          const other = await unit(next.kind);
          await clock(instant(starts) + late + length);
          current = await step('exchange', {
            ...ref(current),
            replacementResourceId: other,
            reason: null,
          });
        };
        if (length !== null) await back(length);
        return Object.assign(back, { exchange });
      };
      /** Another agreed end, as the record's own form changes it. */
      const extend = async (days: number) => {
        const result = await world.invoke(`${type.local}_update`, {
          recordId,
          expectedRevision: (await world.read(type.local, recordId)).revision,
          patch: {
            [`${NS}field.${type.local}_ends_at`]: value(
              after(starts, days * DAY),
            ),
          },
        });
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      };
      const launch = {
        compositionAction: `${NS}action.${type.local}_billing_generate`,
      };
      const seen = async () => {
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
        return { taskToken, shown };
      };
      /** Generate charges pressed where it is refused: what the page says. */
      const refused = async () => {
        const { shown } = await seen();
        assert.doesNotMatch(shown.html, /name="preparedId"/u);
        return words(shown.html);
      };
      /** Another agreed start, as the record's own form changes it. */
      const startAt = async (civil: string) => {
        const done = await world.invoke(`${type.local}_update`, {
          recordId,
          expectedRevision: (await world.read(type.local, recordId)).revision,
          patch: { [`${NS}field.${type.local}_starts_at`]: value(civil) },
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      /** The confirmation of Generate charges, seen but not pressed yet. */
      const prepare = async () => {
        const { taskToken, shown } = await seen();
        const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
          shown.html,
        )?.[1];
        assert.ok(preparedId, words(shown.html).slice(-900));
        const press = async () =>
          words(
            (
              await post({
                ...launch,
                taskToken,
                preparedId,
                taskStage: 'confirm',
              })
            ).html,
          );
        return { shown: words(shown.html), press };
      };
      /** Generate charges as the page asks for it: seen, then done. */
      const generate = async () => {
        const { shown, press } = await prepare();
        assert.match(await press(), /Generate charges: done/u);
        return shown;
      };
      /** The invoice lines of this hire, in the order drafted. */
      const lines = async (on: string | null = null) =>
        (
          await pool.query<{
            cents: string;
            line: string;
            days: number;
            invoice: string;
          }>(
            `SELECT l.cents::text AS cents, l.line_id::text AS line,
                    round(extract(epoch FROM l.period_end-l.period_start)/86400)::int AS days,
                    s.document_id::text AS invoice
             FROM platform.billing_charge_lines l
             JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
            WHERE s.service_record=$1 AND ($2::uuid IS NULL OR s.document_id=$2) ORDER BY l.period_start, l.line_id`,
            [recordId, on],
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
      /** Elapsed time since the agreed start, on the test's clock. */
      const elapsed = (ms: number) => clock(instant(starts) + ms);
      /**
       * The recorded use corrected by so much, by the booking kernel's own
       * functions: the form that makes these record types offers no action
       * for it, so no page can be asked.
       */
      const correct = async (moved: {
        start?: number;
        end?: number;
        /** Only the first hand-over: an exchange after it stays where it was. */
        first?: true;
      }) => {
        await clock(Date.now());
        await pool.query(
          `DO $$ DECLARE prior platform.booking_commitments; fact platform.booking_commitments;
             ev platform.booking_use_revisions; seen platform.booking_receipts; i platform.trust_action_invocations; at_time timestamptz := now(); earliest timestamptz; BEGIN
             SELECT f.* INTO STRICT prior FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id='${recordId}';
             SELECT b.* INTO STRICT seen FROM platform.booking_receipts b JOIN platform.booking_history h USING (tenant_id,environment_id,receipt_id)
               WHERE h.booking_id=prior.booking_id AND h.revision=prior.revision;
             SELECT * INTO STRICT i FROM platform.trust_action_invocations v WHERE v.invocation_id=seen.receipt_id;
             UPDATE platform.booking_commitments SET revision=revision+1 WHERE booking_id=prior.booking_id RETURNING * INTO STRICT fact;
             SELECT min(effective_start) INTO earliest FROM north_star_internal.booking_current_evidence(prior) WHERE evidence_kind='use';
             FOR ev IN SELECT * FROM north_star_internal.booking_current_evidence(prior) WHERE evidence_kind IN ('use','assignment')
               AND (${String(!moved.first)} OR effective_start=earliest) LOOP
               ev.effective_start := ev.effective_start + interval '${String(moved.start ?? 0)} milliseconds';
               ev.effective_end := ev.effective_end + interval '${String(moved.end ?? 0)} milliseconds';
               PERFORM north_star_internal.booking_write_evidence(fact,ev,at_time); END LOOP;
             PERFORM north_star_internal.booking_record_change(prior,fact,seen.release_id,jsonb_build_object(
                 'executionPrincipal',jsonb_build_object('kind',i.execution_principal_kind,'principalId',i.execution_principal_id),
                 'subject',jsonb_build_object('kind',i.subject_principal_kind,'principalId',i.subject_principal_id),
                 'initiatingHumanId',i.initiating_human_id,'approvingHumanId',i.approving_human_id,'cause',i.causation_id,
                 'requestId',i.request_id,'channel',i.channel,'policyVersion',i.policy_version),seen.operation_id,
               gen_random_uuid(),seen.input,'corrected',at_time,at_time); END $$`,
        );
      };
      /** The invoice this hire was last billed on. */
      const invoice = async () =>
        (
          await pool.query<{ id: string }>(
            `SELECT document_id::text AS id FROM platform.billing_charge_sets
              WHERE service_record=$1 AND document_id IS NOT NULL ORDER BY created_at DESC LIMIT 1`,
            [recordId],
          )
        ).rows[0]!.id;
      /** The invoice made ready to issue; what it returns presses Issue. */
      const issuing = async () => {
        const id = await invoice();
        // A draft made anew has taken its earlier lines off.
        const live = (
          await pool.query<{ line: string }>(
            'SELECT line_id::text AS line FROM platform.open_item_supplied_lines WHERE item_id=$1 AND released_at IS NULL',
            [id],
          )
        ).rows.map(({ line }) => line);
        const standing = (await lines(id)).filter((l) => live.includes(l.line));
        const total = standing.reduce((all, l) => all + +l.cents, 0);
        // The company's business day, never the UTC date.
        const { tenantId, environmentId } = app.runtime.identity;
        const today = (
          await pool.query<{ day: string }>(
            'SELECT north_star_internal.business_day($1,$2,$3,now())::text AS day',
            [tenantId, environmentId, COMPANY],
          )
        ).rows[0]!.day;
        const dated = await world.invoke('custom_hire_invoice_update', {
          recordId: id,
          expectedRevision: (await world.read('custom_hire_invoice', id))
            .revision,
          patch: {
            [`${NS}field.custom_hire_invoice_document_date`]: today,
          },
        });
        assert.equal(dated.outcome, 'succeeded', JSON.stringify(dated));
        const drafted = await Promise.all(
          standing.map(({ line }) =>
            world.read('custom_hire_invoice_lines', line),
          ),
        );
        const input = {
          recordId: id,
          expectedRevision: dated.readBack!.revision,
          arguments: {
            total: (total / 100).toFixed(2).replace(/\.?0+$/u, ''),
            postingDigest: (
              await previewPosting(
                pool,
                world,
                'custom_hire_invoice_action_issue',
                id,
              )
            ).postingDigest,
            lineSetDigest: openItemLineSetDigest(
              drafted.map(({ recordId, revision }) => ({ recordId, revision })),
            ),
          },
        };
        return async () => {
          const issued = await world.invoke(
            'custom_hire_invoice_action_issue',
            input,
          );
          assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
        };
      };
      const issue = async () => (await issuing())();
      const voidInvoice = async () => {
        const id = await invoice();
        const done = await world.invoke('custom_hire_invoice_action_void', {
          recordId: id,
          expectedRevision: (await world.read('custom_hire_invoice', id))
            .revision,
          arguments: {},
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      return {
        recordId,
        next,
        booked: booked_,
        step,
        ref,
        /** The record's own page. */
        url: url.href,
        get,
        post,
        unit,
        book,
        out,
        startAt,
        refused,
        extend,
        elapsed,
        prepare,
        generate,
        lines,
        reasons,
        correct,
        issue,
        issuing,
        voidInvoice,
      };
    };
    type Hire = Awaited<ReturnType<typeof hire>>;
    const review = async (
      on: Hire,
      amounts: readonly string[],
      kind?: 'own',
      from = '2026-01-01',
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
        priceFrom: from,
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
        page.includes(`How the part not yet billed is worked out: ${reason}`),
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

    return {
      app,
      world,
      pool,
      hire,
      customer,
      review,
      tables,
      billed,
      remake,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
export type Hires = Omit<Awaited<ReturnType<typeof openHires>>, 'close'>;

export const withHires = (
  name: string,
  types: readonly HireRule[],
  eachPeriod: boolean,
  run: (world: Hires) => Promise<void>,
  options: HiresOptions = {},
) =>
  withEphemeralPostgres(
    name,
    async (database) => {
      const { close, ...world } = await openHires(
        database,
        name,
        types,
        eachPeriod,
        options,
      );
      try {
        await run(world);
      } finally {
        await close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
export const databaseSize = async (pool: Pool) =>
  'database size ' +
  (
    await pool.query<{ size: string }>(
      'SELECT pg_size_pretty(pg_database_size(current_database())) AS size',
    )
  ).rows[0]!.size;
