// postgres-suite: postgres-207 (estimate 300 s)
/**
 * BATCH-258, on PostgreSQL: BILL-AT-CAP-1 beside CREDIT-PART-1, RATE-START-1
 * and GENERATE-POOL-1. Once a hire has ended, "credit it" goes away when
 * credit notes cover what was billed too much, and says the rest before that;
 * an ordinary list works out nothing for a person who may not see invoices;
 * "Ready to bill" is pressed on one connection; a hire billed early is not
 * billed anew there after its rule was made again another way.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import {
  RequestWorkMeter,
  runWithRequestWorkMeter,
} from '../../packages/postgres-provider/src/request-work-meter.js';
import { COMPANY } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import {
  controls,
  DAY,
  HOUR,
  type HireRule,
  type Hires,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

const NS = 'northstar.app:';
const PRICES = ['25', '100', '400', '1000'];
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['hour', 'day', 'week', 'fourWeek'],
  prices: PRICES,
} as const satisfies HireRule;
/** Its rule brings the invoice; the hires' own rule goes live after it. */
const FIRST = {
  ...HIRES,
  local: 'custom_loans',
  label: 'Loans',
  tools: 'Saws',
  schedule: 'end',
  rule: 'Loan rates',
} as const satisfies HireRule;
const REMADE = { ...HIRES, later: true } as const satisfies HireRule;
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * DAY + 4 * HOUR;
const CREDIT = 'custom_hire_credit';
const ended = (amount: string) =>
  `Billed ${amount} more than the time costs; no later bill can take it off, so credit it.`;

/** How often a request reads the prices to work a charge out. */
class TermsMeter extends RequestWorkMeter {
  terms = 0;
  override observe(client: object, text: string, values: unknown) {
    if (/billing_quote_terms/u.test(text)) this.terms += 1;
    super.observe(client, text, values);
  }
}

async function price({ hire }: Hires) {
  const on = await hire(HIRES, AGREED, 2);
  const form = controls(
    await on.get(true),
    'name="priceAmount0"',
    `name="pricePlan" value="${HIRES.rule}"`,
  );
  const shown = await on.post({
    ...form,
    ...Object.fromEntries(
      PRICES.map((amount, k) => [`priceAmount${String(k)}`, amount]),
    ),
    priceFrom: '2026-01-01',
  });
  const done = await on.post(controls(shown.html, 'confirmationGrant'));
  assert.equal(done.status, 303, words(done.html));
}

test(
  'BATCH-258: too much billed beside credit notes, the list without invoices, and the press on one connection',
  { timeout: 1_200_000 },
  async (t) => {
    await withHires(
      'bill-at-cap-credited',
      [{ ...HIRES, exchange: true }],
      false,
      async (hires) => {
        const { app, pool, world, hire, customer } = hires;
        await price(hires);
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const ready = readyPages({ app, pool }, HIRES.local);
        type Hire = Awaited<ReturnType<typeof hire>>;
        const row = async (on: Hire) =>
          words(
            [
              ...ready
                .section(
                  await ready.read(ready.readyUrl()),
                  'Billed too much so far',
                )
                .matchAll(/<tr>[\s\S]*?<\/tr>/gu),
            ]
              .map((m) => m[0])
              .find((one) => one.includes(on.recordId)) ?? '',
          );
        /** A credit note that takes `amount` of one invoice line back. */
        const credit = async (
          party: string,
          billed: { readonly invoice: string; readonly line: string },
          amount: string,
        ) => {
          const id = randomUUID();
          const line = randomUUID();
          const field = (name: string) => `${NS}field.${CREDIT}_${name}`;
          await books.invoke(CREDIT + '_create', {
            recordId: id,
            legalEntityId: COMPANY,
            values: {
              [field('name')]: 'Too much',
              [field('currency')]: 'CAD',
              [field('document_date')]: '2026-06-20',
            },
            relations: {
              [`${NS}relation.${CREDIT}_customer`]: party,
              [`${NS}relation.${CREDIT}_invoice`]: billed.invoice,
            },
          });
          await books.invoke(CREDIT + '_lines_create', {
            recordId: line,
            legalEntityId: COMPANY,
            values: {
              [field('lines_amount')]: amount,
              [field('lines_line_number')]: '1',
            },
            relations: {
              [`${NS}relation.${CREDIT}_lines_parent`]: id,
              [`${NS}relation.${CREDIT}_lines_invoice_line`]: billed.line,
            },
          });
          const issue = async () => {
            const operation = CREDIT + '_action_issue';
            const { postingDigest } = await previewPosting(
              pool,
              world,
              operation,
              id,
            );
            await books.invoke(operation, {
              recordId: id,
              expectedRevision: await books.revision(CREDIT, id),
              arguments: {
                total: amount,
                postingDigest,
                lineSetDigest: openItemLineSetDigest([
                  {
                    recordId: line,
                    revision: await books.revision(CREDIT + '_lines', line),
                  },
                ]),
              },
            });
          };
          return { id, issue };
        };

        await t.test(
          'a hire that ended: credits lower what is too much, and end it',
          async () => {
            const party = await customer('Credited customer');
            const on = await hire(HIRES, AGREED, 90, party);
            const back = await on.out(null);
            await on.elapsed(REACHED);
            await on.generate();
            const [line] = await ready.standing(on);
            await books.issue(line!, '2026-05-19', '1000');
            await back(20 * DAY);
            // It came back on day 8: a week and a day, 500.00.
            await on.correct({ end: -12 * DAY });
            await on.elapsed(40 * DAY);
            const says = async (amount: string | null) => {
              const page = words(await on.get());
              const review = await on.generate();
              const listed = await row(on);
              for (const [where, text] of Object.entries({
                page,
                review,
                listed,
              }))
                if (amount === null)
                  assert.doesNotMatch(
                    text,
                    /more than the time costs|credit it/u,
                    `${where} still asks for a credit`,
                  );
                else
                  assert.ok(
                    text.includes(ended(amount)),
                    `${where} does not say ${amount}: ${text.slice(-1500)}`,
                  );
              assert.match(review, /Nothing new to charge\./u);
            };
            await says('500.00');
            const part = await credit(party, line!, '200');
            // A draft credits nothing yet.
            await says('500.00');
            await part.issue();
            await says('300.00');
            await (await credit(party, line!, '300')).issue();
            await says(null);
          },
        );

        await t.test(
          'a list works out no charge for a person who may not see invoices',
          async () => {
            const permission = `${NS}permission.${HIRE_INVOICE}_read`;
            const shown = [
              await hire(HIRES, AGREED, 90),
              await hire(HIRES, AGREED, 90),
            ];
            for (const on of shown) await on.out(null);
            await shown[0]!.elapsed(2 * DAY);
            const records = await Promise.all(
              shown.map(async ({ recordId }) => ({
                recordId,
                revision: await books.revision(HIRES.local, recordId),
              })),
            );
            const { chargesSoFar, entry } = app.runtime;
            /** What the list asks the database about charges. */
            const asked = async () => {
              const meter = new TermsMeter();
              // The read a list with a "Charge so far" column makes.
              const { status } = await runWithRequestWorkMeter(meter, () =>
                entry.run({ headers: ready.headers }, (view) =>
                  chargesSoFar.read(view, {
                    quoteQueryId: chargesSoFar.quoteFor(
                      view,
                      `${NS}entity.${HIRES.local}`,
                    )!,
                    records,
                    company: COMPANY,
                  }),
                ),
              );
              return { status, terms: meter.terms };
            };
            const may = await asked();
            assert.equal(may.status, 'read');
            assert.ok(may.terms > 0, 'the list works out no charge');
            const taken = await pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
              [permission],
            );
            assert.ok(taken.rowCount, 'nobody held ' + permission);
            try {
              assert.deepEqual(
                await asked(),
                { status: 'withheld', terms: 0 },
                'charges are worked out and then dropped',
              );
            } finally {
              await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
                [permission],
              );
            }
          },
        );

        await t.test(
          'one tool exchanged for another inside a period billed at its price: billed as one stretch',
          async () => {
            // The right to exchange is given by name, never by itself.
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT tenant_id,environment_id,role_id,$2,resource_id FROM platform.current_policy_permission_grants
                WHERE permission_id=$1 AND revoked_at IS NULL`,
              ['start', 'exchange'].map(
                (verb) => `${NS}permission.${HIRES.local}_tools_${verb}`,
              ),
            );
            const on = await hire(HIRES, AGREED, 90);
            const back = await on.out(null);
            await back.exchange(5 * DAY);
            await on.elapsed(REACHED - HOUR);
            await on.generate();
            assert.deepEqual(await ready.standing(on), []);
            await on.elapsed(REACHED);
            await on.generate();
            await back.exchange(20 * DAY);
            await back(30 * DAY);
            await on.elapsed(30 * DAY + HOUR);
            // One press bills one period, with or without an exchange.
            let presses = 0;
            while (!/Nothing new to charge\./u.test(await on.generate()))
              assert.ok(++presses < 5, 'every press bills something');
            // 1,000.00 for 28 days and two more days at 100.00.
            assert.deepEqual(
              (await ready.standing(on)).map((l) => l.cents),
              ['100000', '20000'],
              'an exchange changed what the time costs',
            );
          },
        );

        await t.test(
          '"Ready to bill" is pressed on a pool of one connection',
          async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null);
            await on.elapsed(REACHED);
            const said = await onPoolOfOne('Ready to bill', () =>
              ready.press({ [on.recordId]: '1000.00' }),
            );
            assert.deepEqual(
              (await ready.standing(on)).map((l) => l.cents),
              ['100000'],
              'the press on one connection billed nothing: ' + said,
            );
          },
        );
      },
      { onTestClock: true, credits: true },
    );
  },
);

test(
  'BATCH-258: billed early, its rule made again month by month: "Ready to bill" refuses in words',
  { timeout: 900_000 },
  async () => {
    await withHires(
      'bill-at-cap-remade',
      [FIRST, REMADE],
      false,
      async (hires) => {
        const { app, pool, world, hire, remake } = hires;
        await price(hires);
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const ready = readyPages({ app, pool }, HIRES.local);
        const on = await hire(HIRES, AGREED, 90);
        await on.out(null);
        await on.elapsed(REACHED);
        await on.generate();
        const [line] = await ready.standing(on);
        await books.issue(line!, '2026-05-19', '1000');
        await remake([
          FIRST,
          { ...REMADE, schedule: 'month', eachPeriod: true },
        ]);
        await price(hires);
        await publishedEarlier({ pool });
        await on.elapsed(40 * DAY);
        const refusal = /billed under an earlier form of this rule/u;
        assert.match(words(await ready.read(ready.readyUrl())), refusal);
        const said = await ready.press({ [on.recordId]: '1000.00' });
        assert.match(said, refusal);
        assert.deepEqual(
          (await ready.standing(on)).map((l) => l.cents),
          ['100000'],
          'billed time was billed anew',
        );
      },
      { onTestClock: true },
    );
  },
);
