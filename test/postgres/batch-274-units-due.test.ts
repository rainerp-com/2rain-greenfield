// postgres-suite: postgres-559 (estimate 150 s)
/**
 * BATCH-274: an order with two units (SEVERAL-UNITS-1) beside the days to pay
 * (CUSTOMER-TERMS-1) and beside income booked over months. By hand: 90.00 a
 * day, 3 and 5 days, 270.00 + 450.00 = 720.00 on one draft; 45 days from
 * 3 June are 18 July, 14 days are 17 June.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { refusal } from '../helpers/customer-terms-world.js';
import { publishedEarlier } from '../helpers/hire-invoices.js';
import { later } from '../helpers/proof-hire-price.js';
import { entity, field, relation, type Json } from '../helpers/proof-names.js';
import { N, withProofWorld } from '../helpers/proof-world.js';
import {
  INVOICE,
  OPEN_STEPS,
  ORDER,
  UNIT,
  openOrders,
} from '../helpers/several-units.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** The same steps without stock, whose days lie in the past here; the lines of
 * the new invoice may run over months. */
const STEPS: readonly Step[] = OPEN_STEPS.filter(
  ({ name }) => !/move the pump in stock/u.test(name),
).map((step) => ({
  ...step,
  draft: (...args: Parameters<Step['draft']>) => {
    const patch = step.draft(...args) as unknown as Json;
    return {
      ...patch,
      ...(Array.isArray(patch.patches) && {
        patches: (patch.patches as Json[]).map((one) =>
          one.kind === 'declareOpenItemPosting' &&
          one.entity === entity(INVOICE)
            ? { ...one, recognizeOverTime: 'periods' }
            : one,
        ),
      }),
    } as never;
  },
}));
const terms: Step = {
  name: 'When it is due: the unit, then its order, the customer, 30 days',
  draft: () =>
    ({
      kind: 'declareDueTerms',
      entity: entity(INVOICE),
      companyDays: '30',
      orders: [`${entity(UNIT)} new`, `${relation(`${UNIT}_parent`)} new`],
    }) as never,
};

test(
  'two units of one order: one due date, and income over months beside them',
  {
    timeout: 1_200_000,
  },
  (t) =>
    withProofWorld('batch-274-units-due', STEPS, async (w) => {
      const s = await openOrders(w);
      const { runtime } = w.app;
      /** What the page of a confirmed press says, and its yes. */
      const confirmed = async (
        operationId: string,
        record: string,
        whole = false,
      ) =>
        runtime.entry.run(MANAGER, async (view) => {
          const { review, grant } =
            await runtime.operationGateway.prepareIssueConfirmation(
              view,
              operationId,
              record,
              COMPANY,
              undefined,
              undefined,
              ...(whole ? ([true] as const) : []),
            );
          const done = await runtime.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input: review.input,
              idempotencyKey: randomUUID(),
              confirmationGrant: grant,
            },
            runtime.operationMediation.issueInvocation(view, 'UI'),
          );
          assert.equal(done.outcome, 'succeeded');
          return review.summary;
        });
      const ISSUE = `${N}operation.${INVOICE}_action_issue`;
      const issue = (invoice: string) => confirmed(ISSUE, invoice);
      const due = async (invoice: string) =>
        (await w.world.read(INVOICE, invoice)).values[
          field(`${INVOICE}_due_date`)
        ];
      await w.clock('2026-04-01T09:00');
      const priced = await s.order(s.alder, 'Prices');
      await s.prices(
        (await priced.unit('2026-04-02T09:00', '2026-04-03T09:00')).line,
      );
      await publishedEarlier(w, '2026-03-01');
      await w.ship([terms]);
      /** Two units, 3 and 5 days, on one draft dated 3 June. */
      const drafted = async (start: string, own?: string) => {
        await w.clock(later(start, -1));
        const o = await s.ordered(
          [start, later(start, 3)],
          [start, later(start, 5)],
        );
        const [a, b] = o.units.map(({ line }) => line) as [string, string];
        await w.edit(ORDER, o.id, { days_to_pay: '45' });
        if (own) await w.edit(UNIT, b, { days_to_pay: own });
        await w.clock(start);
        for (const unit of o.units) await unit.out();
        await w.clock(later(start, 3));
        await o.units[0]!.back();
        await w.clock(later(start, 5));
        await o.units[1]!.back();
        assert.equal(await s.generate(o.id), 'succeeded');
        const [invoice, ...more] = await s.invoicesOf(a, b);
        assert.equal(more.length, 0);
        assert.deepEqual(
          [await s.cents(a), await s.cents(b)],
          [['27000'], ['45000']],
        );
        await w.clock('2026-06-03T12:00');
        await w.edit(INVOICE, invoice!, { document_date: '2026-06-03' });
        return { o, a, b, invoice: invoice! };
      };

      await t.test(
        'an order of 45 days: one draft of 720.00, due 18 July; income over months stands beside its units',
        async () => {
          const { o, a, b, invoice } = await drafted('2026-05-08T09:00');
          const read = await runtime.entry.run(MANAGER, (view) =>
            runtime.operationGateway.prepareIssueConfirmation(
              view,
              ISSUE,
              invoice,
              COMPANY,
            ),
          );
          assert.match(read.review.summary, /Total CAD 720\.00/u);
          assert.match(
            read.review.summary,
            /Due 2026-07-18: 45 days, as the /u,
          );
          // A charge is billed as it was worked out: months typed on the line of
          // a unit are refused by its name, and Generate puts the line back.
          await w.edit(
            `${INVOICE}_lines`,
            (await w.charges(a, INVOICE))[0]!.line,
            { recognize_from: '2026-06-01', recognition_periods: '2' },
          );
          assert.match(
            await refusal(issue(invoice)),
            /Unit 1.* was changed by hand after it was drafted \(.*and that is part of what it bills\. Use .* again to put back what is billed\./u,
          );
          assert.equal(await s.generate(o.id), 'succeeded');
          assert.deepEqual(await s.invoicesOf(a, b), [invoice]);
          assert.deepEqual(
            [await s.cents(a), await s.cents(b)],
            [['27000'], ['45000']],
          );
          // 90.00 typed by hand, over June and July: 61 days.
          await w.create(
            `${INVOICE}_lines`,
            {
              line_number: '99',
              item: 'Care plan',
              amount: '90',
              recognize_from: '2026-06-01',
              recognition_periods: '2',
            },
            { parent: invoice },
          );
          // Each unit is earned by the end of its own days: the second on 13 May.
          await w.edit(INVOICE, invoice, { document_date: '2026-05-12' });
          assert.match(await refusal(issue(invoice)), /unearnedSuppliedLine/u);
          await w.edit(INVOICE, invoice, { document_date: '2026-06-03' });
          const said = await issue(invoice);
          assert.match(said, /Total CAD 810\.00/u);
          assert.match(said, /Due 2026-07-18: 45 days, as the /u);
          assert.equal(await due(invoice), '2026-07-18');
          const booked = async () =>
            Object.fromEntries(
              (
                await w.pool.query<{ month: string; cents: string }>(
                  `SELECT to_char(x.accounting_date,'YYYY-MM') AS month,
                        sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::text AS cents
                   FROM platform.ledger_lines l
                   JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
                   JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)
                      =(l.tenant_id,l.environment_id,l.company_id,l.account_id)
                  WHERE l.company_id=$1 AND a.kind_role_id='northstar.ledger:role.revenue'
                  GROUP BY 1 ORDER BY 1`,
                  [COMPANY],
                )
              ).rows.map(({ month, cents }) => [month, Number(cents)]),
            );
          assert.deepEqual(await booked(), { '2026-06': 72_000 });
          await w.clock('2026-08-01T09:00');
          for (let month = 0; month < 2; month += 1)
            await confirmed(
              `${N}operation.bookkeeping_recognition_run`,
              COMPANY,
              true,
            );
          // 720.00 and 44.26 in June, 45.74 in July.
          assert.deepEqual(await booked(), {
            '2026-06': 76_426,
            '2026-07': 4_574,
          });
        },
      );

      await t.test(
        'one unit with 14 days of its own: not issued, one date typed on the draft is the way out',
        async () => {
          const { invoice } = await drafted('2026-05-20T09:00', '14');
          const said = await refusal(issue(invoice));
          assert.match(
            said,
            /different days to pay: due 2026-06-17 and 2026-07-18\. Type the one due date on this draft\. Nothing was issued\./u,
          );
          await w.edit(INVOICE, invoice, { due_date: '2026-07-01' });
          const typed = await issue(invoice);
          assert.match(typed, /Total CAD 720\.00/u);
          assert.match(typed, /Due 2026-07-01, as typed/u);
          assert.equal(await due(invoice), '2026-07-01');
        },
      );
    }),
);
