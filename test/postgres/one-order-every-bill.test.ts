// postgres-suite: postgres-704 (estimate 107 s)
/**
 * BATCH-285 on PostgreSQL: one order on which every way to a bill meets. Work
 * agreed at 324.00, a line of it that the supplier charged 15.00 more for than
 * was expected (18.00 to the customer), 700.00 for its ground by the day but
 * for the days it was struck off, and an extra of 350.00 agreed beside it.
 * Every amount stands on one issued bill, once; its tent goes out only when it
 * is paid; and the books are in balance.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { withGoingWorld, type GoingWorld } from '../helpers/going-out-world.js';
import { publishedEarlier } from '../helpers/hire-invoices.js';
import { BILL, EXTRA, JOB } from '../helpers/money-asks-design.js';
import { MANAGER, said } from '../helpers/money-asks-world.js';
import { withStaffOwner } from '../helpers/staff-role-assignment.js';
import {
  AHEAD,
  NOTE,
  ONE_ORDER_STEPS,
  PAID_OUT,
  REQUEST,
  WISH,
  WORK,
} from '../helpers/one-order-design.js';
import { field, N, ZONE } from '../helpers/proof-names.js';
import { controls } from '../helpers/rate-hires.js';

const DAY = 86_400_000;

/** The wall clock of the company at an instant. */
const wall = (at: number) =>
  new Date(at)
    .toLocaleString('sv-SE', { timeZone: ZONE })
    .slice(0, 16)
    .replace(' ', 'T');

async function office(w: GoingWorld) {
  const today = wall(Date.now()).slice(0, 10);
  const outfitter = await w.create('party', {
    number: 'S-1',
    name: 'Outfitter',
  });
  /** A job on its ground from `began` until `ends`, instants. */
  const job = async (name: string, began: number, ends: number) => {
    const at = (instant: number) => ({
      schemaVersion: 'northstar.date-time-value/v1',
      civil: wall(instant),
      zone: ZONE,
    });
    return w.create(
      JOB,
      { name, currency: 'CAD', starts_at: at(began), ends_at: at(ends) },
      { customer: w.customer },
    );
  };
  let lines = 0;
  const work = (
    on: string,
    what: string,
    values: Record<string, string>,
    links: Record<string, string> = {},
  ) =>
    w.create(
      WORK,
      { line_number: String((lines += 1)), work: what, ...values },
      { parent: on, ...links },
    );
  /** Ten ropes asked for at 120.00 in all, for this job. */
  const wish = async (on: string) => {
    const request = await w.create(REQUEST, { name: 'Ask', currency: 'CAD' });
    return w.create(
      WISH,
      {
        line_number: '1',
        wish: 'Ropes',
        count: '10',
        measure: 'pcs',
        worth: '120',
        agreed: '120',
      },
      { parent: request, for_the_job: on },
    );
  };
  /** The outfitter's bill for it, a draft. */
  const note = async (on: string, asked: string, amount: string) => {
    const id = await w.create(
      NOTE,
      { name: 'Note', currency: 'CAD', document_date: today },
      { supplier: outfitter },
    );
    await w.create(
      `${NOTE}_lines`,
      { line_number: '1', item: 'Ropes', amount, count: '10', measure: 'pcs' },
      { parent: id, job: on, wish: asked },
    );
    return id;
  };
  const issueNote = async (id: string) =>
    w.confirm(
      `${NOTE}_action_issue`,
      await w.review(`${NOTE}_action_issue`, id),
    );
  /** Asked for, and let through by one who holds the role, with a reason. */
  const letThrough = async (id: string) => {
    const input = await w.onRecord(NOTE, id);
    await w.runtime.entry.run(MANAGER, (view) =>
      w.runtime.recordApprovals.submit(
        view,
        `${N}operation.${NOTE}_action_issue`,
        input as never,
        COMPANY,
      ),
    );
    await asChecker(w, async (run) => {
      const [asked] = (
        await run((view) => w.runtime.recordApprovals.worklist(view))
      ).filter((one) => one.recordId === id && one.status === 'PENDING');
      assert.ok(asked, 'nothing waits for the checker');
      await run((view) =>
        w.runtime.recordApprovals.decide(
          view,
          asked.approvalId,
          'APPROVED',
          'Agreed by phone',
        ),
      );
    });
  };
  /** So much paid to the outfitter before its note, for this job. */
  const paidAhead = async (on: string, amount: string) => {
    const paper = async (type: string, more: Record<string, string>) =>
      w.create(
        type,
        { name: 'Ahead', currency: 'CAD', document_date: today, amount },
        { supplier: outfitter, ...more },
      );
    const payment = await paper(PAID_OUT, {});
    const { rows } = await w.pool.query<{ id: string }>(
      `SELECT account_id::text AS id FROM platform.ledger_accounts
        WHERE kind_role_id='northstar.ledger:role.cash' ORDER BY account_code LIMIT 1`,
    );
    await w.confirm(
      `${PAID_OUT}_action_issue`,
      await w.runtime.entry.run(MANAGER, (view) =>
        w.runtime.operationGateway.prepareIssueConfirmation(
          view,
          `${N}operation.${PAID_OUT}_action_issue`,
          payment,
          COMPANY,
          undefined,
          rows[0]!.id,
        ),
      ),
    );
    const id = await paper(AHEAD, { held_for: on });
    await w.confirm(
      `${AHEAD}_action_issue`,
      await w.review(`${AHEAD}_action_issue`, id, {
        source: payment,
        applicationId: randomUUID(),
      }),
    );
  };
  /** 100.00 a day from the start of the year, on the page of a job. */
  const priced = async (on: string) => {
    const url = w.urlOf(JOB, on);
    url.searchParams.set('prices', '1');
    const shown = await w.visit(url, {
      ...controls((await w.visit(url)).html, 'name="priceAmount0"'),
      priceAmount0: '100',
      priceFrom: '2026-01-01',
    });
    const done = await w.visit(url, controls(shown.html, 'confirmationGrant'));
    assert.equal(done.status, 303, done.text.slice(-900));
    await publishedEarlier(w);
  };
  /** Its last change by that action, as if it had been made at that moment. */
  const madeAt = async (on: string, action: string, instant: number) => {
    const client = await w.pool.connect();
    const table = 'platform.trust_business_change_documents';
    const rule = 'trust_business_change_documents_reject_update';
    try {
      await client.query('SET session_replication_role = replica');
      await client.query(`ALTER TABLE ${table} DISABLE RULE ${rule}`);
      const { rowCount } = await client.query(
        `UPDATE ${table} SET recorded_at=$3 WHERE record_id=$1 AND action_id LIKE '%' || $2`,
        [on, action, new Date(instant).toISOString()],
      );
      assert.equal(rowCount, 1, action);
      await client.query(`ALTER TABLE ${table} ENABLE RULE ${rule}`);
      await client.query('RESET session_replication_role');
    } finally {
      client.release();
    }
  };
  const moved = async (on: string, action: string, instant: number) => {
    assert.equal(await w.move(JOB, action, on), 'done');
    await madeAt(on, action, instant);
  };
  /** "Generate charges" on the job's page, seen and done: what it showed. */
  const charge = async (on: string) => {
    const read = await w.task(JOB, on, 'billing_generate');
    if (read.offered) await read.yes();
    return read.review.text;
  };
  /** Every line of every bill that is not void: what it says and its amount. */
  const billed = async () => {
    const found: { state: string; amount: string; item: string }[] = [];
    for (const { recordId, values } of await w.world.list(
      `northstar.app:query.${BILL}_list`,
    )) {
      const state = String(
        Object.values(values).find(
          (value) => typeof value === 'string' && value.includes(':state.'),
        ),
      )
        .split('_')
        .at(-1)!;
      for (const line of await w.linesOf(recordId))
        found.push({
          state,
          amount: Number(line.values[field(`${BILL}_lines_amount`)]).toFixed(2),
          item: String(line.values[field(`${BILL}_lines_item`)]),
        });
    }
    return found;
  };
  /** The one draft there is, issued. */
  const issueDraft = async () => {
    const drafts = [];
    for (const { recordId, values } of await w.world.list(
      `northstar.app:query.${BILL}_list`,
    ))
      if (JSON.stringify(values).includes('_draft"')) drafts.push(recordId);
    assert.equal(drafts.length, 1, 'one draft');
    await w.issue(drafts[0]!);
    return drafts[0]!;
  };
  return {
    job,
    work,
    wish,
    note,
    issueNote,
    letThrough,
    paidAhead,
    priced,
    moved,
    charge,
    billed,
    issueDraft,
  };
}

/** What one person who holds the role "Checker" does, signed in. */
async function asChecker(
  { app, pool }: GoingWorld,
  work: (
    run: <T>(ask: (view: RequestRuntimeView) => Promise<T>) => Promise<T>,
  ) => Promise<void>,
) {
  const { tenantId, environmentId } = app.runtime.identity;
  const { host, port, user, database } = pool.options;
  const connection = { host, port, user, database } as pg.PoolConfig;
  const own = new pg.Pool({
    ...connection,
    max: 3,
    user: 'north_star_runtime',
  });
  try {
    await withStaffOwner(
      pool,
      connection,
      { tenantId, environmentId },
      async ({ account, give }) => {
        const principalId = await account('Cho Checker');
        await give(principalId, 'Checker');
        const entry = new AuthenticatedRequestRuntimeEntryAdapter(
          new AuthenticatedRequestEntryAdapter(async () => ({
            tenantId,
            environmentId,
            principalId,
          })),
          new PostgresRequestRuntimeViewService(own),
          new PostgresCurrentPolicyGateway(own, []),
        );
        await work((ask) => entry.run({}, ask));
      },
    );
  } finally {
    await own.end();
  }
}

test('one order, and every way to a bill', { timeout: 900_000 }, (t) =>
  withGoingWorld(
    'one-order-every-bill',
    async (w) => {
      const x = await office(w);
      const now = Date.now();
      const began = now - 8.5 * DAY;
      const order = await x.job('Gala', began, began + 8.25 * DAY);
      await x.priced(order);
      const asked = await x.wish(order);
      await x.work(
        order,
        'Ropes',
        { agreed: '144', guessed: '120' },
        { asked_for_as: asked },
      );
      await x.work(order, 'Stage', { agreed: '180' });
      const extra = await w.priced(EXTRA, 'Fire bowl', [['Bowl', '350']], {
        job: order,
      });

      const bills: string[] = [];

      await t.test('the days it was struck off are not charged', async () => {
        // Five days have begun, two pass struck off, and two more to its end.
        await x.moved(order, 'strike_off', began + 4.25 * DAY);
        await x.moved(order, 'take_up_again', began + 6.25 * DAY);
        const shown = await x.charge(order);
        assert.match(shown, /700\.00/u);
        bills.push(await x.issueDraft());
        assert.deepEqual(await w.amounts(bills[0]!), ['700.00']);
        assert.match(await x.charge(order), /Nothing new to charge/u);
      });

      await t.test('work, what it cost more, and the extra', async () => {
        await w.bill(JOB, order);
        bills.push(await x.issueDraft());
        assert.deepEqual(await w.amounts(bills[1]!), ['144.00', '180.00']);
        // 135.00 for what was expected at 120.00. It waits for a yes, and until
        // then the customer is charged nothing for it.
        const dearer = await x.note(order, asked, '135');
        assert.match(
          await said(x.issueNote(dearer)),
          /approv/iu,
          'a note above what was agreed was issued without a yes',
        );
        assert.match(await said(w.bill(JOB, order)), /Nothing new to bill/u);
        await x.letThrough(dearer);
        await x.issueNote(dearer);
        await w.bill(JOB, order);
        bills.push(await x.issueDraft());
        assert.deepEqual(await w.amounts(bills[2]!), ['18.00']);
        assert.match(await said(w.bill(JOB, order)), /Nothing new to bill/u);
        await w.bill(EXTRA, extra.id);
        bills.push(await x.issueDraft());
        assert.deepEqual(await w.amounts(bills[3]!), ['350.00']);
        assert.match(
          await said(w.bill(EXTRA, extra.id)),
          /Nothing new to bill/u,
        );
      });

      const tent = await w.booked(JOB, order);
      const owes = (amount: string) =>
        new RegExp(`Gala is not paid yet: CAD ${amount} is missing`, 'u');
      await t.test(
        'what the outfitter is paid ahead pays nothing',
        async () => {
          await x.paidAhead(order, '500');
          // By a rule that ticks every kind on offer, and by one that ticks none.
          for (const action of ['make_ready', 'settle']) {
            const why = (await w.stops(JOB, action, order)) ?? 'it may go';
            assert.match(why, owes('1,042\\.00'));
            assert.doesNotMatch(
              why,
              /Paid ahead|500\.00/u,
              'money paid to a supplier is said to be held for the customer',
            );
          }
        },
      );

      await t.test('nothing goes out before all of it is paid', async () => {
        const ready = () => w.move(JOB, 'make_ready', order);
        // The extra has a bill of its own, which is not the order's.
        assert.match(await ready(), owes('1,042\\.00'));
        assert.match(await tent.out(), owes('1,042\\.00'));
        await w.pay(bills[0]!, '700');
        assert.match(await ready(), owes('342\\.00'));
        await w.pay(bills[1]!, '324');
        assert.match(await ready(), owes('18\\.00'));
        assert.match(await tent.out(), owes('18\\.00'));
        assert.equal(await tent.state(), 'confirmed');
        const last = await w.pay(bills[2]!, '18');
        assert.equal(await ready(), 'done');
        await last.back();
        assert.match(await tent.out(), owes('18\\.00'));
        await last.again();
        assert.equal(await tent.out(), 'done');
        assert.equal(await tent.state(), 'inUse');
        // Half of the extra is enough for it, and none of the order's money.
        assert.match(
          await w.move(EXTRA, 'go', extra.id),
          /CAD 175\.00 is missing/u,
        );
        await w.pay(bills[3]!, '350');
        assert.equal(await w.move(EXTRA, 'go', extra.id), 'done');
      });

      await t.test('one that is struck off for good', async () => {
        // Its work was asked for and charged by the supplier all the same: that
        // is billed to nobody, and only the four days before are charged.
        const gone = await x.job('Fair', began, began + 8.25 * DAY);
        const for_it = await x.wish(gone);
        await x.work(
          gone,
          'Ropes',
          { agreed: '144', guessed: '120' },
          { asked_for_as: for_it },
        );
        await x.moved(gone, 'strike_off', began + 3.25 * DAY);
        // Not above 10 %: it asks nobody.
        await x.issueNote(await x.note(gone, for_it, '132'));
        assert.notEqual(await said(w.bill(JOB, gone)), 'done');
        assert.match(await x.charge(gone), /400\.00/u);
        assert.deepEqual(await w.amounts(await x.issueDraft()), ['400.00']);
        assert.match(await x.charge(gone), /Nothing new to charge/u);
      });

      await t.test('every amount once, and the books in balance', async () => {
        const lines = await x.billed();
        assert.deepEqual(
          lines.map(({ amount }) => Number(amount)).sort((a, b) => a - b),
          [18, 144, 180, 350, 400, 700],
        );
        const { rows } = await w.pool.query<{ role: string; net: string }>(
          `SELECT a.kind_role_id AS role,
                  sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
             FROM platform.ledger_lines l
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            GROUP BY 1 ORDER BY 1`,
        );
        const uneven = await w.pool.query(
          `SELECT entry_id FROM platform.ledger_lines GROUP BY 1
           HAVING sum(CASE side WHEN 'D' THEN amount ELSE -amount END)<>0`,
        );
        assert.equal(uneven.rows.length, 0, 'an entry that is not even');
        // Two notes, 135.00 and 132.00, are owed and 500.00 is paid ahead; all
        // but the 400.00 of Fair is paid.
        assert.deepEqual(
          rows.map(({ role, net }) => [role.split('.').at(-1), Number(net)]),
          [
            ['cash', -500_00],
            ['expense', 267_00],
            ['payable', -267_00],
            ['prepaid_expense', 500_00],
            ['receivable', 400_00],
            ['revenue', -1_792_00],
            ['undeposited_funds', 1_392_00],
          ],
        );
      });
    },
    ONE_ORDER_STEPS,
  ),
);
