/**
 * LOST-UNIT-2: what a person reads on the page who presses at the same moment
 * as somebody else, or whose step is refused. On `LOST_TOLD_STEPS`, where the
 * report and its undo also ask why.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

import pg from 'pg';

import { physicalNameFor } from '../../packages/compiler/src/index.js';
import { NS } from '../agent/agent-world.js';
import type { LostCase } from './lost-unit-cases.js';
import { lostPages, pageWords, type LostPages } from './lost-unit-pages.js';
import type { LostWorld } from './lost-unit-world.js';
import { TYPES } from './three-in-one-setup.js';

const RENTAL = TYPES.rental;
const LOST_ON = `value:${NS}:field.${RENTAL}_lost_on`;
const WHY = `value:${NS}:field.${RENTAL}_why`;
type Page = Awaited<ReturnType<LostPages['send']>>;

/** Two people with names, each in a role of their own. */
async function named(w: LostWorld): Promise<void> {
  await w.admin.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     SELECT DISTINCT ON (m.principal_id) m.tenant_id,m.environment_id,m.principal_id,decode($1,'hex')||decode(md5(m.principal_id::text),'hex'),
            CASE r.role_key WHEN 'local-demo-manager' THEN 'Mona Manager' ELSE 'Bo Buyer' END,'attended handoff','active'
       FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      ORDER BY m.principal_id,r.role_key DESC
     ON CONFLICT (tenant_id,environment_id,principal_id) DO NOTHING`,
    [randomBytes(16).toString('hex')],
  );
}
/** While `run` goes on, the manager's role has not got the right. */
async function managerWithout(
  w: LostWorld,
  right: string,
  run: () => Promise<void>,
): Promise<void> {
  const set = (value: string) =>
    w.admin.query(
      `UPDATE platform.current_policy_permission_grants g SET revoked_at=${value}
         FROM platform.current_policy_roles r
        WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
          AND r.role_key='local-demo-manager' AND g.permission_id=$1`,
      [`${NS}:permission.${right}`],
    );
  assert.equal((await set('clock_timestamp()')).rowCount, 1, right);
  try {
    await run();
  } finally {
    await set('NULL');
  }
}
/** Stock of the company is closed through this moment. */
const stockClosed = async (w: LostWorld, through: string | null) =>
  w.admin.query(
    `UPDATE ${await w.table('inventory_period_lock')} SET ${pg.escapeIdentifier(
      physicalNameFor(
        'column',
        `${NS}:field.inventory_period_lock_closed_through`,
      ),
    )}=$2 WHERE legal_entity_id=$1`,
    [w.company, through],
  );

async function pages(
  w: LostWorld,
  run: (p: {
    readonly p: LostPages;
    /** The review a person reads before the yes. */
    readonly review: (
      rental: string,
      action: 'report_lost' | 'undo_report_lost',
      actor?: string,
      day?: number,
    ) => Promise<Page>;
    readonly yes: (rental: string, page: Page, actor?: string) => Promise<Page>;
  }) => Promise<void>,
): Promise<void> {
  await named(w);
  const p = await lostPages(w);
  try {
    await run({
      p,
      review: async (rental, action, actor, day = -3) => {
        const asked = await p.ask(RENTAL, rental, action, {}, actor);
        return p.send(
          RENTAL,
          rental,
          {
            ...asked.form,
            [WHY]: action === 'report_lost' ? 'Stolen' : 'Found',
            ...(action === 'report_lost' ? { [LOST_ON]: w.day(day) } : {}),
          },
          actor,
        );
      },
      yes: (rental, page, actor) => p.yes(RENTAL, rental, page, actor),
    });
  } finally {
    await p.close();
  }
}
/** Neither the words for a missing right, nor those for no reason at all. */
const saysWhy = ({ said }: Page) =>
  assert.doesNotMatch(
    said,
    /Access denied|cannot yet present|refusal code|do the steps one by one|Open the record and choose/u,
  );

export const PAGE_CASES: readonly LostCase[] = [
  {
    name: 'two people report and take back at the same moment: one does it, the other reads who did and when',
    async run(w) {
      const rental = await w.out('Two at once', await w.unit('Loader P1'), 10);
      await pages(w, async ({ review, yes }) => {
        for (const action of ['report_lost', 'undo_report_lost'] as const) {
          const label =
            action === 'report_lost' ? 'Report lost' : 'Undo report lost';
          const [mona, bo] = [
            await review(rental, action, 'manager'),
            await review(rental, action, 'buyer'),
          ];
          const answers = await Promise.all([
            yes(rental, mona, 'manager'),
            yes(rental, bo, 'buyer'),
          ]);
          const first = answers.findIndex(({ status }) => status === 200);
          const second = answers[1 - first]!;
          assert.equal(second.status, 409, second.said);
          saysWhy(second);
          assert.match(
            second.said,
            new RegExp(
              `${['Mona Manager', 'Bo Buyer'][first]!} did “${label}” here already, on \\w+ \\d+, \\d{4}`,
              'u',
            ),
          );
          // And who comes later still, on a page left open.
          const late = first ? await yes(rental, mona, 'manager') : second;
          assert.match(late.said, /did “.+” here already/u);
        }
        assert.equal(await w.state(RENTAL, rental), 'agreed');
      });
    },
  },
  {
    name: 'the two halves of a double click read one answer, and it was done once',
    async run(w) {
      const rental = await w.out('Double', await w.unit('Loader P2'), 10);
      const known = new Set((await w.bills()).map(({ id }) => id));
      await pages(w, async ({ review, yes }) => {
        const page = await review(rental, 'report_lost');
        const both = await Promise.all([yes(rental, page), yes(rental, page)]);
        for (const { status, said } of both) {
          assert.equal(status, 200, said);
          assert.match(said, /Report lost complete/u);
        }
        assert.equal((await w.bills(known)).length, 1);
      });
    },
  },
  {
    name: 'any other action: who pressed first is named, a double click reads its answer, and a change between is told',
    async run(w) {
      const unit = await w.unit('Loader P3');
      const other = await w.unit('Loader P4');
      await pages(w, async ({ p }) => {
        // Its page asks for a yes; what that page sends is the press.
        const fresh = async (record: string, actor: string) =>
          (await p.ask(TYPES.unit, record, 'send_to_repair', {}, actor)).form;
        const [a, b] = [
          await fresh(unit, 'manager'),
          await fresh(unit, 'buyer'),
        ];
        const answers = await Promise.all([
          p.send(TYPES.unit, unit, a, 'manager'),
          p.send(TYPES.unit, unit, b, 'buyer'),
        ]);
        const first = answers.findIndex(({ status }) => status === 200);
        const second = answers[1 - first]!;
        assert.equal(second.status, 409, second.said);
        assert.match(
          second.said,
          new RegExp(
            `${['Mona Manager', 'Bo Buyer'][first]!} did “Send to repair” here already`,
            'u',
          ),
        );
        saysWhy(second);
        // The same form twice at once.
        const twice = await fresh(other, 'manager');
        for (const { status, said } of await Promise.all([
          p.send(TYPES.unit, other, twice),
          p.send(TYPES.unit, other, twice),
        ]))
          assert.equal(status, 200, said);
        // Something else was done to it since.
        const third = await w.unit('Loader P5');
        const stale = await fresh(third, 'buyer');
        await w.world.invoke(`${TYPES.unit}_update`, {
          recordId: third,
          expectedRevision: await w.revision(TYPES.unit, third),
          patch: { [`${NS}:field.${TYPES.unit}_name`]: 'Loader P5 red' },
        });
        const told = await p.send(TYPES.unit, third, stale, 'buyer');
        assert.equal(told.status, 409, told.said);
        assert.match(
          told.said,
          /Mona Manager changed this record on .+, after you opened it\. Your own press did nothing\./u,
        );
      });
    },
  },
  {
    name: 'stock that is closed for the day is named as the reason, for the report and for its undo; nothing is done',
    async run(w) {
      const rental = await w.out('Closed', await w.unit('Loader P6'), 10);
      await pages(w, async ({ review, yes }) => {
        const before = await w.stock();
        await stockClosed(w, new Date(Date.now() + 86_400_000).toISOString());
        const refused = await review(rental, 'report_lost');
        await stockClosed(w, null);
        assert.equal(refused.status, 422);
        saysWhy(refused);
        assert.match(
          refused.said,
          /Stock is closed through \d{4}-\d{2}-\d{2}/u,
        );
        assert.deepEqual(await w.stock(), before);
        const done = await yes(rental, await review(rental, 'report_lost'));
        assert.equal(done.status, 200, done.said);
        const lost = await w.stock();
        await stockClosed(w, new Date(Date.now() + 86_400_000).toISOString());
        const undo = await review(rental, 'undo_report_lost');
        await stockClosed(w, null);
        assert.equal(undo.status, 422);
        saysWhy(undo);
        assert.match(undo.said, /Stock is closed through \d{4}-\d{2}-\d{2}/u);
        assert.deepEqual(await w.stock(), lost);
      });
    },
  },
  {
    name: 'who may not see costs reads that costs are the reason and which role can confirm, and no figure; so of any missing right',
    async run(w) {
      const rental = await w.out('Rights', await w.unit('Loader P7'), 10);
      const role =
        /Somebody with the role “Local Demo Full Release”(?: or “Owner”)? can do/u;
      const costs = /you may not see costs, so you cannot confirm this\./u;
      await pages(w, async ({ review, yes }) => {
        const told = async (
          right: string,
          action: 'report_lost' | 'undo_report_lost',
          words: RegExp,
        ) =>
          managerWithout(w, right, async () => {
            const page = await review(rental, action);
            assert.equal(page.status, 422, page.said);
            saysWhy(page);
            assert.match(page.said, words);
            assert.match(page.said, role);
            assert.doesNotMatch(page.said, /“Local Demo Manager”/u);
            // Of what the goods cost, nothing.
            if (words === costs) assert.doesNotMatch(page.said, /9,?400/u);
          });
        await told('goods_receipt_line_read', 'report_lost', costs);
        await told(
          'custom_customer_invoices_action_issue',
          'report_lost',
          /You can't use Issue on/u,
        );
        const done = await yes(rental, await review(rental, 'report_lost'));
        assert.equal(done.status, 200, done.said);
        await told('goods_receipt_line_read', 'undo_report_lost', costs);
        await told(
          'custom_customer_invoices_action_void',
          'undo_report_lost',
          /You can't use “Void” on customer invoices, which is a part of this/u,
        );
        await told(
          'custom_rental_orders_lines_stock_return_put_back',
          'undo_report_lost',
          /You can't use “.+”.*, which is a part of this/u,
        );
        assert.equal(await w.state(RENTAL, rental), 'lost');
      });
    },
  },
  {
    name: 'two people issue one invoice at the same moment: it is issued once, and the other reads by whom',
    async run(w) {
      const { recordId: bill } = await w.world.create(
        TYPES.invoice,
        { name: 'By hand', currency: 'CAD', document_date: w.day(0) },
        { customer: w.make.customer },
      );
      await w.world.create(
        `${TYPES.invoice}_lines`,
        { line_number: '1', amount: '25' },
        { parent: bill },
      );
      await pages(w, async ({ p }) => {
        const review = (actor: string) =>
          p.ask(TYPES.invoice, bill, 'issue', {}, actor);
        const [mona, bo] = [await review('manager'), await review('buyer')];
        const answers = await Promise.all([
          p.yes(TYPES.invoice, bill, mona, 'manager'),
          p.yes(TYPES.invoice, bill, bo, 'buyer'),
        ]);
        const first = answers.findIndex(({ status }) => status === 200);
        const second = answers[1 - first]!;
        assert.notEqual(second.status, 200, second.said);
        saysWhy(second);
        assert.match(
          second.said,
          new RegExp(
            `${['Mona Manager', 'Bo Buyer'][first]!} did “Issue” here already`,
            'u',
          ),
        );
      });
    },
  },
  {
    name: 'the record’s history tells the loss and its undo: day, reason, who, and the numbers of what was made, each to who may read it',
    async run(w) {
      const rental = await w.out('History', await w.unit('Loader P9'), 10);
      const known = new Set((await w.bills()).map(({ id }) => id));
      await pages(w, async ({ p, review, yes }) => {
        const day = new Intl.DateTimeFormat('en', {
          dateStyle: 'medium',
          timeZone: 'UTC',
        }).format(new Date(w.day(-3)));
        const rows = async () =>
          [
            ...(await p.send(RENTAL, rental)).html.matchAll(
              /<tr role="row" data-record-change>([\s\S]*?)<\/tr>/gu,
            ),
          ]
            .map(([, row]) => pageWords(row!).trim())
            .filter((row) => row.includes('Done with it'));
        await yes(rental, await review(rental, 'report_lost'));
        const [bill] = await w.bills(known);
        const reported = new RegExp(
          `Mona Manager Report lost[.] Lost on: ${day}[.] Why: Stolen[.] Done with it: [^.]*Loader P9; [^.]*slip: [^;]+; Customer invoices: ${bill!.number!}[.]`,
          'u',
        );
        const first = await rows();
        assert.equal(first.length, 1, first.join('\n'));
        assert.match(first[0]!, reported);
        await yes(
          rental,
          await review(rental, 'undo_report_lost', 'buyer'),
          'buyer',
        );
        const both = await rows();
        assert.equal(both.length, 2, both.join('\n'));
        assert.match(
          both[0]!,
          new RegExp(
            `Bo Buyer Undo report lost[.] Lost on: ${day}[.] Why: Found[.] Done with it: [^.]*return: [^;]+; Customer invoices: ${bill!.number!}; [^.]*Loader P9[.]`,
            'u',
          ),
        );
        assert.match(both[1]!, reported);
        // Who may not read invoices reads that there is one, and no number.
        await managerWithout(w, 'custom_customer_invoices_read', async () => {
          const told = (await rows()).join(' ');
          assert.match(told, /Customer invoices: a record you cannot open/u);
          assert.ok(!told.includes(bill!.number!), told);
        });
      });
    },
  },
  {
    name: 'who pressed first, and which roles may, is told to nobody without the right to the record or to the press',
    async run(w) {
      const unit = await w.unit('Loader P10');
      const asked = () =>
        w.world.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => ({
            since: await w.world.runtime.pressTold.changedSince(
              view,
              w.company,
              { entityId: `${NS}:entity.${TYPES.unit}`, recordId: unit },
              `${NS}:operation.${TYPES.unit}_action_write_off`,
              1,
            ),
            roles: await w.world.runtime.pressTold.rolesFor(view, w.company, [
              `${NS}:operation.${TYPES.unit}_action_write_off`,
            ]),
          }),
        );
      await w.world.invoke(`${TYPES.unit}_action_write_off`, {
        recordId: unit,
        expectedRevision: await w.revision(TYPES.unit, unit),
      });
      const told = await asked();
      assert.equal(told.since?.same, true);
      assert.ok(told.roles.length > 0);
      await managerWithout(w, `${TYPES.unit}_read`, async () => {
        assert.equal((await asked()).since, null);
      });
      await managerWithout(w, `${TYPES.unit}_action_write_off`, async () => {
        assert.deepEqual((await asked()).roles, []);
      });
    },
  },
];
