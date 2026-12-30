// postgres-suite: postgres-894 (estimate 100 s)
/**
 * CHARGE-SPEED-1 on PostgreSQL: the kinds of order `charge-speed.test.ts` has
 * not, on pages: one that is back in part, one with rooms by the calendar month,
 * two things let as one package, a taxed invoice, and another currency; a page
 * asked by a person who sees only their own orders, and one of a second company.
 * Every amount was worked out by hand and stands beside its order; each record
 * is asked on its page, by itself, and with nothing asked together.
 *
 * Orders, pumps, hoses, rooms and loans are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { ChargeSoFar } from '../../packages/canonical-model/src/billing-running-charge.js';
import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { compiledRoleReads } from '../../packages/canonical-model/src/role-reads.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  draftPriceRule,
} from '../../packages/customization/src/index.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { askingAlone } from '../../packages/postgres-provider/src/charge-page.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  N,
  ZONE,
  entity,
  field,
  relation,
  type Json,
} from '../helpers/proof-names.js';
import {
  when,
  withProofWorld,
  type Booked,
  type ProofWorld,
} from '../helpers/proof-world.js';
import { taxCatalog } from '../helpers/sales-tax-world.js';
import {
  INVOICE,
  openOrders,
  OPEN_STEPS,
  ORDER,
  priceOf,
  RULE,
  UNIT,
} from '../helpers/several-units.js';
import {
  link,
  recordType,
  set,
  type Step,
} from '../helpers/three-in-one-setup.js';

const HOSE = 'custom_hoses';
const ROOM = `${ORDER}_rooms`;
const ROOM_RULE = 'Room rate';
const LOAN = 'custom_loans';
const LOAN_RULE = 'Loan rate';
const CLERK = 'clerk';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** A person whose role is kept to the orders that name them. */
const clerk = { headers: { cookie: 'northstar-demo-actor=buyer' } };

const dates = (type: string) =>
  (['Starts at', 'Ends at'] as const).map((label) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entity(type) },
    fieldId: field(`${type}_${label.toLowerCase().replace(' ', '_')}`),
    label,
    required: true,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
  }));
/** Lines of a type that are rooms, priced by the calendar month. */
const rooms = (of: string, lines: string, rule: string): readonly Step[] => [
  {
    name: `Rooms of ${of}, with dates`,
    draft: () =>
      set([
        {
          kind: 'addLineTable',
          entity: entity(of),
          label: 'Rooms',
          fields: [{ label: 'What', type: 'text', required: true }],
        },
        ...dates(lines),
      ]),
  },
  {
    name: `The price of a room of ${of}, by the calendar month`,
    draft: (authored) =>
      draftPriceRule(authored, {
        record: entity(lines),
        name: rule,
        unit: 'month',
        schedule: 'calendarMonth',
        currency: 'CAD',
        customer: relation(`${of}_customer`),
        currencyField: field(`${of}_currency`),
        start: field(`${lines}_starts_at`),
        end: field(`${lines}_ends_at`),
        zone: ZONE,
        invoice: { target: entity(INVOICE) },
      }),
  },
];
const STEPS: readonly Step[] = [
  ...OPEN_STEPS.filter(
    ({ name }) =>
      !/move the pump in stock|The price rule of a unit/u.test(name),
  ),
  {
    name: 'Hoses',
    draft: () =>
      recordType('Hoses', [{ label: 'Name', type: 'text', required: true }]),
  },
  {
    name: 'A unit takes a hose beside its pump',
    draft: (authored) => {
      const resources = bookableResourceTargets(authored as never);
      const hose = draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(HOSE) },
      });
      return set([
        hose,
        draftBookingSlot(
          resources,
          bookingOwnerTargets(authored as never),
          {
            kind: 'declareBookingSlot',
            bookingSlot: {
              action: 'declare',
              ownerEntityId: entity(UNIT),
              resourceEntityId: entity(HOSE),
              role: 'hose',
              roleLabel: 'Hose',
              fulfilment: 'tracked',
              maxBackdateDays: 31,
            },
          },
          [hose],
        ),
      ]);
    },
  },
  {
    name: 'The price of a unit, every 28 days',
    draft: (authored) =>
      draftPriceRule(authored, priceOf({ schedule: 'days28', prepared: true })),
  },
  ...rooms(ORDER, ROOM, ROOM_RULE),
  {
    name: 'Loans, in dollars of another country',
    draft: () =>
      set([
        recordType('Loans', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
        ]),
        link(entity(LOAN), 'Customer', entity('party')),
        ...dates(LOAN),
      ]),
  },
  {
    name: 'The price of a loan',
    draft: (authored) =>
      draftPriceRule(authored, {
        record: entity(LOAN),
        name: LOAN_RULE,
        unit: 'day',
        also: ['week'],
        schedule: 'end',
        currency: 'USD',
        customer: relation(`${LOAN}_customer`),
        currencyField: field(`${LOAN}_currency`),
        start: field(`${LOAN}_starts_at`),
        end: field(`${LOAN}_ends_at`),
        zone: ZONE,
        invoice: { target: entity(INVOICE) },
      }),
  },
  {
    name: 'Tax on the invoices',
    draft: () => ({
      kind: 'declareDocumentTax',
      schemaVersion: 'v6',
      entity: entity(INVOICE),
    }),
  },
  {
    name: 'A clerk may do everything with what the company added',
    draft: (authored) => ({
      kind: 'saveStaffRole',
      role: {
        roleKey: CLERK,
        label: 'Clerk',
        applicationPermissions: (authored.permissions as Json[])
          .map((one) => String(one.permissionId))
          .filter((id) => id.includes(':permission.custom_')),
      },
    }),
  },
];
const START = '2027-06-01T09:00';
const FIVE_WEEKS_ON = '2027-07-31T09:00';
const NOW = '2027-07-02T00:00';

/** What a cell says: [comes to, billed, not yet billed, currency]. */
const figuresOf = (cell: ChargeSoFar | undefined) =>
  cell?.status === 'charge'
    ? [cell.total, cell.billed, cell.unbilled, cell.currency]
    : cell?.reason;
const all = (cells: Readonly<Record<string, ChargeSoFar>>, of: Named) =>
  Object.fromEntries(
    Object.entries(of).map(([kind, id]) => [kind, figuresOf(cells[id])]),
  );
type Named = Readonly<Record<string, string>>;
type Expected = Readonly<Record<string, readonly string[] | string>>;
/** Words and no amount: of an order the person may not see. */
const CLOSED = 'no amount';
/** Of an order of another company: none of its lines, so nothing. */
const NOTHING = ['0.00', '0.00', '0.00', 'CAD'];
/** These are the amounts, and what is closed has words without one. */
const sees = (said: ReturnType<typeof all>, expected: Expected) => {
  const closed = Object.keys(expected).filter((k) => expected[k] === CLOSED);
  for (const kind of closed) {
    assert.equal(typeof said[kind], 'string', `${kind} is told an amount`);
    assert.doesNotMatch(String(said[kind]), /\d\.\d\d|CAD|USD/u, kind);
  }
  assert.deepEqual(
    { ...said, ...Object.fromEntries(closed.map((kind) => [kind, CLOSED])) },
    expected,
  );
};

/** Presses and prices in another company than the one of `w`. */
function elsewhere(w: ProofWorld, company: string) {
  const world = worldOver(
    w.app.runtime,
    w.world.databaseName,
    '',
    w.world.tenantSlug,
    company,
  );
  const create = async (type: string, values: Json, links: Named) =>
    (await world.create(type, values as never, links)).recordId;
  /** The price of a plan for everyone, from the page of `holder`. */
  const publish = async (
    type: string,
    holder: string,
    planId: string,
    values: Named,
  ) => {
    const plan = BillingPlanSchema.parse(
      (w.authored().billingPlans as { id: string; bindings?: unknown }[]).find(
        (one) => one.id === planId && one.bindings,
      ),
    );
    const action = String(plan.bindings!.publishOperationId).split(
      ':operation.',
    )[1]!;
    const at = async () => ({
      recordId: holder,
      expectedRevision: (await world.read(type, holder)).revision,
    });
    await w.press(`${type}_update`, {
      ...(await at()),
      patch: {
        [field(action.replace(/_publish$/u, '_proposal'))]: JSON.stringify({
          schemaVersion: 'northstar.billing-rate-table/v1',
          version: '1',
          currency: plan.currency,
          selector: { kind: 'base' },
          planDigest: compileRatePlan(plan).digest,
          effectiveFrom: '2020-01-01T00:00:00.000Z',
          values,
        }),
      },
    });
    await w.press(action, await at());
  };
  return { world, create, publish };
}

test(
  'CHARGE-SPEED-1: pages with a part return, a month, a package, a tax, another currency, a clerk and a second company',
  { timeout: 1_200_000 },
  async (t) => {
    await withProofWorld(
      'charge-speed-kinds',
      [],
      async (w) => {
        const s = await openOrders(w);
        const {
          tenant,
          environment,
          clerk: clerkId,
        } = await w.world.runtime.entry.run(clerk, (view) =>
          Promise.resolve({
            tenant: view.tenantId,
            environment: view.environmentId,
            clerk: view.principalId,
          }),
        );

        /** The answers of one page, as a person asks it. */
        const read = (
          type: string,
          of: Named,
          {
            who = manager,
            company = COMPANY as string,
            due = false,
            /** The company each record is really of. */
            home = {} as Named,
          } = {},
        ) =>
          w.world.runtime.entry.run(who, async (view) => {
            const { chargesSoFar } = w.app.runtime;
            const records = [];
            for (const [kind, recordId] of Object.entries(of))
              records.push({
                recordId,
                revision: (
                  await elsewhere(w, home[kind] ?? company).world.read(
                    type,
                    recordId,
                  )
                ).revision,
              });
            const { mock } = t;
            const began = performance.now();
            // What it says when it has the time, not how fast this machine is.
            const slow = mock.method(performance, 'now', () => began);
            try {
              const answer = await chargesSoFar.read(view, {
                quoteQueryId: chargesSoFar.quoteFor(view, entity(type))!,
                records,
                company,
                due,
              });
              assert.ok(answer.status === 'read', JSON.stringify(answer));
              return answer.cells;
            } finally {
              slow.mock.restore();
            }
          });
        const text = (cell: unknown) =>
          JSON.stringify(cell, (key, value: unknown) =>
            key === 'asOf'
              ? undefined
              : typeof value === 'bigint'
                ? String(value)
                : value,
          );
        /** The page comes to these amounts, and each record says the same by
         * itself, and when nothing is asked together. */
        const comesTo = async (
          type: string,
          of: Named,
          expected: Expected,
          how: Parameters<typeof read>[2] = {},
        ) => {
          for (const due of [false, true]) {
            const page = await read(type, of, { ...how, due });
            const said = all(page, of);
            sees(said, expected);
            for (const [kind, id] of Object.entries(of)) {
              const alone = (): ReturnType<typeof read> =>
                read(type, { [kind]: id }, { ...how, due });
              const itself = text((await askingAlone(alone))[id]);
              assert.equal(text(page[id]), itself, `${kind}, on the page`);
              assert.equal(
                text((await alone())[id]),
                itself,
                `${kind}, by itself`,
              );
            }
          }
        };

        await w.clock('2027-05-31T09:00');
        const span = [START, FIVE_WEEKS_ON] as const;
        const room = (
          order: string,
          n: number,
          from: string,
          to: string,
          at = elsewhere(w, COMPANY),
        ) =>
          at.create(
            ROOM,
            {
              line_number: String(n),
              what: `Room ${String(n)}`,
              starts_at: when(from),
              ends_at: when(to),
            },
            { parent: order },
          );
        /** The customer some of it is for, who may sign in as well. */
        const person = await w.party('Clerk');
        await w.press('party_role_create', {
          recordId: randomUUID(),
          values: {
            [field('party_role_kind')]: `${N}option.worker`,
            [field('party_role_status')]: `${N}option.active`,
          },
          relations: { [relation('party_role_party')]: person },
        });
        let made = 0;
        /** As many units, each with a pump of its own, held and confirmed. */
        const ordered = async (customer: string, units: number) => {
          const one = await s.order(customer, `Kind ${String((made += 1))}`);
          const some = [];
          for (let k = 1; k <= units; k += 1) {
            const unit = await one.unit(...span);
            await s.goesOut(unit, `K-${String(made)}${String(k)}`);
            some.push(unit);
          }
          return { ...one, units: some };
        };
        const plain = await ordered(s.alder, 3);
        const partBack = await ordered(person, 3);
        const packed = await ordered(s.alder, 2);
        const taxed = await ordered(person, 2);
        const both = await ordered(s.alder, 1);
        const month = await s.order(person, 'Rooms');
        const abroad = await s.order(s.alder, 'In other dollars', {
          currency: 'USD',
        });
        await room(month.id, 1, '2027-06-01T00:00', '2027-08-01T00:00');
        const half = await room(
          month.id,
          2,
          '2027-06-01T00:00',
          '2027-06-16T00:00',
        );
        await room(both.id, 1, '2027-06-01T00:00', '2027-08-01T00:00');
        await room(abroad.id, 1, '2027-06-01T00:00', '2027-08-01T00:00');
        await w.publish(UNIT, plain.units[0]!.line, RULE, {
          day: '100',
          week: '500',
          fourWeek: '1500',
        });
        await w.publish(ROOM, half, ROOM_RULE, { price: '300' });

        // A hose goes out with the pump of one line, and is let with it.
        const hose = await w.create(HOSE, { name: 'H-1' });
        const { line } = packed.units[0]!;
        let booked: Booked | undefined;
        const withHose = async (verb: string, args: Json) => {
          const done = await w.press(
            `${UNIT}_hose_${verb}`,
            await w.onRecord(UNIT, line, args),
          );
          booked = done.capabilityResult as unknown as Booked;
        };
        const current = () => ({
          bookingId: booked!.bookingId,
          bookingRevision: booked!.revision,
        });
        await withHose('hold', {
          resourceId: hose,
          quantity: '1',
          interval: { kind: 'time', start: START, end: FIVE_WEEKS_ON },
        });
        await withHose('confirm', current());
        await w.clock(START);
        await withHose('start', { ...current(), reason: null });
        for (const one of [plain, partBack, packed, taxed, both])
          for (const unit of one.units) await unit.out();
        await w.clock('2027-06-11T09:00');
        await partBack.units[0]!.back();

        // The invoice of one order, with tax on it: 10 % and 4 %, invented.
        await taxCatalog(
          w.pool,
          [tenant, environment, COMPANY],
          ['2180', '2190'],
        );
        await w.clock('2027-06-29T10:00');
        assert.equal(await s.generate(taxed.id), 'succeeded');
        const lines = (
          await Promise.all(taxed.units.map((u) => w.charges(u.line, INVOICE)))
        ).flat();
        const { invoice } = lines[0]!;
        await w.edit(INVOICE, invoice, { document_date: '2027-06-29' });
        for (const { line: id } of lines)
          await w.edit(`${INVOICE}_lines`, id, { tax_code: 'BOTH' });
        const plan = await previewPosting(
          w.pool,
          w.world,
          `${INVOICE}_action_issue`,
          invoice,
        );
        await w.press(
          `${INVOICE}_action_issue`,
          await w.onRecord(INVOICE, invoice, {
            total: '3420.00',
            postingDigest: plan.postingDigest,
            lineSetDigest: openItemLineSetDigest(
              (await w.linesOf(INVOICE, invoice)).map(
                ({ recordId, revision }) => ({ recordId, revision }),
              ),
            ),
          }),
        );
        await w.clock(NOW);

        const orders = {
          plain: plain.id,
          partBack: partBack.id,
          packed: packed.id,
          taxed: taxed.id,
          both: both.id,
          month: month.id,
          abroad: abroad.id,
        };
        /**
         * Worked out by hand. A unit: 100.00 a day, 500.00 a week, 1500.00 for
         * 4 weeks, billed every 28 days from 1 June 09:00; its first period
         * ended on 29 June, and the second still runs. A room: 300.00 a calendar
         * month, a part of one by its days; June has ended, July still runs.
         */
        const COMES_TO = {
          // 3 x 1500.00.
          plain: ['4500.00', '0.00', '4500.00', 'CAD'],
          // One is back after 10 days: 500.00 + 3 x 100.00. The two others:
          // 2 x 1500.00.
          partBack: ['3800.00', '0.00', '3800.00', 'CAD'],
          // A pump with its hose is one line with one price, and one more pump:
          // 2 x 1500.00, not 3.
          packed: ['3000.00', '0.00', '3000.00', 'CAD'],
          // 2 x 1500.00 on an invoice of 3420.00: the 420.00 of tax is no charge.
          taxed: ['3000.00', '3000.00', '0.00', 'CAD'],
          // A pump and a room: 1500.00 + 300.00.
          both: ['1800.00', '0.00', '1800.00', 'CAD'],
          // A room for the whole of June, 300.00, and one for 15 of its 30
          // days, 150.00.
          month: ['450.00', '0.00', '450.00', 'CAD'],
          // Its prices are in CAD and the order is not: no amount at all.
          abroad:
            'Room 1: The record’s customer, currency, dates or quantity do not fit the plan.',
        };

        await t.test(
          'a part return, a package, a tax, a month and another currency on one page',
          () => comesTo(ORDER, orders, COMES_TO),
        );

        const loans: Record<string, string> = {};
        const LOANS_COME_TO = {
          // 3 days: 3 x 40.00.
          days: ['120.00', '0.00', '120.00', 'USD'],
          // 10 days: 200.00 + 3 x 40.00.
          weeks: ['320.00', '0.00', '320.00', 'USD'],
          here: 'The record’s customer, currency, dates or quantity do not fit the plan.',
        };
        await t.test('a page in another currency', async () => {
          const loan = (ends: string, currency = 'USD', customer = s.alder) =>
            w.create(
              LOAN,
              {
                name: 'Loan',
                currency,
                starts_at: when(START),
                ends_at: when(ends),
              },
              { customer },
            );
          loans.days = await loan('2027-06-04T09:00');
          loans.weeks = await loan('2027-06-11T09:00', 'USD', person);
          loans.here = await loan('2027-06-04T09:00', 'CAD');
          await w.publish(
            LOAN,
            loans.days,
            LOAN_RULE,
            { day: '40', week: '200' },
            { currency: 'USD' },
          );
          await comesTo(LOAN, loans, LOANS_COME_TO);
        });

        await t.test(
          'who sees only their own orders gets the amounts of those, and of the others nothing',
          async () => {
            // No company can set this up: whoever is kept to their own of a
            // type is refused beside its prices or bookings. So the page is
            // asked once more behind that door, as if the release had it.
            const kept = [ORDER, LOAN].map((type) => ({
              kind: 'declareRoleReads',
              roleKey: CLERK,
              entity: entity(type),
              hiddenFields: [],
              ownBy: relation(`${type}_customer`),
            }));
            for (const one of kept)
              assert.match(
                JSON.stringify(
                  await w.service.draft(one as never, 'visualBuilder'),
                ),
                /cannot be kept to its own records of (?:Orders|Loans): .* would still show, or use, those of others/u,
              );
            const roleReads = compiledRoleReads({
              ...w.authored(),
              roleReads: kept.map((one) => ({
                roleKey: one.roleKey,
                entityId: one.entity,
                ownRelationId: one.ownBy,
              })),
            });
            const asIfKept = async (run: () => Promise<void>) => {
              const query = await w.world.runtime.entry.run(manager, (view) =>
                Promise.resolve(view.projections.query.payload),
              );
              const parts = Object.keys(query as object).join();
              // Asked of the release's own list of queries, and of nothing else.
              Object.defineProperty(Object.prototype, 'roleReads', {
                configurable: true,
                get(this: object) {
                  return 'queries' in this && Object.keys(this).join() === parts
                    ? roleReads
                    : undefined;
                },
              });
              try {
                await run();
              } finally {
                delete (Object.prototype as { roleReads?: unknown }).roleReads;
              }
            };
            await w.pool.query(
              `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
               VALUES($1,$2,$3,decode(repeat('ab',32),'hex'),'Clerk','attended','active') ON CONFLICT DO NOTHING`,
              [tenant, environment, clerkId],
            );
            await w.pool.query(
              `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
               VALUES($1,$2,$3,$4,$5,$3)`,
              [tenant, environment, clerkId, entity('party'), person],
            );
            await w.pool.query(
              `UPDATE platform.current_policy_roles r
                  SET role_key = 'staff-business:' || $4 || ':' || r.role_id::text
                 FROM platform.current_policy_memberships m
                WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
                  AND (r.tenant_id, r.environment_id) = ($1, $2) AND m.principal_id = $3`,
              [tenant, environment, clerkId, CLERK],
            );
            const own = ['partBack', 'month', 'taxed'];
            await asIfKept(async () => {
              await comesTo(
                ORDER,
                orders,
                Object.fromEntries(
                  Object.entries(COMES_TO).map(([kind, amounts]) => [
                    kind,
                    own.includes(kind) ? amounts : CLOSED,
                  ]),
                ),
                { who: clerk },
              );
              await comesTo(
                LOAN,
                loans,
                { ...LOANS_COME_TO, days: CLOSED, here: CLOSED },
                { who: clerk },
              );
              // Whoever has another role still sees them all.
              assert.deepEqual(
                all(await read(ORDER, orders), orders),
                COMES_TO,
              );
            });
          },
        );

        await t.test(
          'a second company has its own prices and amounts, and neither page tells of the other',
          async () => {
            const second: string = randomUUID();
            await w.press('legal_entity_create', {
              recordId: second,
              relations: {},
              values: {
                [field('legal_entity_code')]: 'SECOND',
                [field('legal_entity_name')]: 'Second company',
                [field('legal_entity_is_default')]: false,
                [field('legal_entity_status')]:
                  `${N}option.legal_entity_status_active`,
              },
            });
            const there = elsewhere(w, second);
            const order = (name: string) =>
              there.create(
                ORDER,
                { name, currency: 'CAD' },
                { customer: s.alder },
              );
            const theirs = {
              one: await order('One room'),
              two: await order('Two rooms'),
            };
            const june = ['2027-06-01T00:00', '2027-08-01T00:00'] as const;
            const priced = await room(theirs.one, 1, ...june, there);
            await room(theirs.two, 1, ...june, there);
            await room(theirs.two, 2, june[0], '2027-06-16T00:00', there);
            await there.publish(ROOM, priced, ROOM_RULE, { price: '660' });
            // 660.00 a month there: June, and June with 15 of its 30 days more.
            const COMES_TO_THERE = {
              one: ['660.00', '0.00', '660.00', 'CAD'],
              two: ['990.00', '0.00', '990.00', 'CAD'],
            };
            await comesTo(ORDER, theirs, COMES_TO_THERE, { company: second });
            const mixed = { ...orders, ...theirs };
            const home = { one: second, two: second } as Named;
            const here = Object.fromEntries(
              Object.keys(orders).map((kind) => [kind, COMPANY]),
            );
            // A page asked with an order of the other company: the pages never
            // ask so, for their records are those of a list of one company.
            for (const [asked, amounts, foreign] of [
              [{ home }, COMES_TO, theirs],
              [{ company: second, home: here }, COMES_TO_THERE, orders],
            ] as const) {
              const page = await read(ORDER, mixed, asked);
              assert.deepEqual(
                all(page, mixed),
                {
                  ...Object.fromEntries(
                    Object.keys(foreign).map((kind) => [kind, NOTHING]),
                  ),
                  ...amounts,
                },
                'a page tells of an order of another company',
              );
              for (const id of Object.values(foreign))
                assert.doesNotMatch(text(page[id]), /Unit|Room|K-\d/u);
            }
            // A record without lines is refused there.
            sees(
              all(
                await read(LOAN, loans, {
                  company: second,
                  home: Object.fromEntries(
                    Object.keys(loans).map((kind) => [kind, COMPANY]),
                  ),
                }),
                loans,
              ),
              { days: CLOSED, weeks: CLOSED, here: CLOSED },
            );
          },
        );
      },
      STEPS,
    );
  },
);
