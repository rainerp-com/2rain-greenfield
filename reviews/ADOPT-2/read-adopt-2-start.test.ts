// READ-ADOPT-2 (world of books-start-clicks), was postgres-818 (estimate 75 s)
/**
 * BOOKS-START-1 on PostgreSQL: "Start the books" as it ships, by clicking. A shop
 * without books takes the ready-made set in Customize, is offered the start on
 * Today, reads the accounts of its province, unticks one and adds its credit
 * card, says yes once, issues its first invoice and books its first bank line.
 * A company that has issued papers already is told why it cannot begin.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { START_THE_BOOKS } from '../../packages/domain/src/starters/start-the-books.js';
import { START_ACCOUNTS_SOURCE } from '../../packages/canonical-model/src/books-start-source.js';
import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
import {
  firstOf,
  supplierTypes,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { addTo, partOn, withoutBooks } from '../helpers/no-books-design.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { readyList } from '../helpers/source-lists.js';
import { NEW_YARD, readySetWorld } from '../helpers/ready-set-world.js';

const INVOICE = 'custom_yard_invoice';
/** A paper a customer owes, of a type this company made. */
const invoiceType = {
  kind: 'changeSet',
  patches: (supplierTypes() as { patches: unknown[] }).patches.flatMap(
    (patch) => {
      const text = JSON.stringify(patch);
      return /allocation|office_payment|Office payment/u.test(text)
        ? []
        : [
            JSON.parse(
              text
                .replaceAll('custom_office_bill', INVOICE)
                .replaceAll('Office bill', 'Yard invoice')
                .replaceAll('"payable"', '"receivable"')
                .replaceAll('role.expense', 'role.revenue'),
            ) as unknown,
          ];
    },
  ),
};

const NS = 'northstar.app';
/** READ-ADOPT-2: a new yard without one paper. Who sets up its books may read everything but ONE kind of paper.
 * Nothing stands in the way of its books, so "Start the books" has to be offered, as it is before ADOPT-2. */
test('who may not read one kind of paper starts the books of a company that has no papers', { timeout: 600_000 }, async (t) => {
  await withMonthlyBooks('read-adopt-start', [], async (w) => {
    const s = await readySetWorld(w); const scope = [w.tenantId, w.environmentId];
    const customize = await openCustomizeService({ compiledApplication: w.compiledApplication, databaseUrl: w.databaseUrl, tenantSlug: 'read-adopt-start' });
    try { const { outcome } = await customize.service.draftStarter('small-shop', ['books', 'bank'].map((step) => ({ step }))); assert.ok(outcome.status === 'drafted', JSON.stringify(outcome).slice(0, 900));
      await customize.service.approve(outcome.patchId); await customize.service.activate(outcome.patchId); } finally { await customize.close(); }
    const second = '10000000-0000-4000-8000-0000000000ac'; const made = await w.world.invoke('legal_entity_create', { recordId: second, relations: {}, values: { [`${NS}:field.legal_entity_name`]: 'Second Yard', [`${NS}:field.legal_entity_code`]: 'SECOND', [`${NS}:field.legal_entity_is_default`]: false, [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active` } } as never); assert.equal(made.outcome, 'succeeded');
    await w.bill(await w.supplier('Heron Boats'), 'Before the books', '12', firstOf(0), second, undefined, INVOICE);
    const manager = await (w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, ((view: any) => Promise.resolve(view.principalId)) as never) as Promise<string>);
    const read = `${NS}:permission.${INVOICE}_read`;
    const kind = (on: boolean) => w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'clock_timestamp()'} WHERE (tenant_id,environment_id,permission_id)=($1,$2,$4) AND role_id IN (SELECT role_id FROM platform.current_policy_memberships WHERE principal_id=$3 AND revoked_at IS NULL)`, [...scope, manager, read]);
    const look = async () => { const today = await s.today(NEW_YARD); const set = s.at(START_THE_BOOKS.setId, NEW_YARD); const page = await set.open(); return { set, page, offered: /have not begun yet\. Start them\?/u.test(today.text), why: /[^.]*(?:cannot be told just now|issued papers already)[^.]*\.[^.]*\./u.exec(today.text + page.text)?.[0] ?? null }; };
    const papers = async () => (await w.pool.query('SELECT 1 FROM platform.open_item_post_dispositions WHERE company_id=$1', [NEW_YARD])).rowCount; assert.equal(await papers(), 0, 'the company has a paper');
    const all = await look(); t.diagnostic(`TOLD who reads every kind: ${JSON.stringify({ offered: all.offered, why: all.why, status: all.page.status })}`); assert.ok(all.offered && all.page.status === 200 && !all.why, 'the control: with every kind it can be begun');
    assert.equal((await kind(false)).rowCount! > 0, true, 'no such right');
    const one = await look(); t.diagnostic(`TOLD who may not read one kind: ${JSON.stringify({ offered: one.offered, why: one.why, status: one.page.status, page: one.page.text.slice(0, 400) })}`);
    const there = await s.today(second); t.diagnostic(`TOLD a company with one unseen paper: ${/Start them\?.{0,260}/u.exec(there.text)?.[0] ?? 'not offered'}`);
    const answers = { day: firstOf(-1), place: 'other', 'accounts.0.code': '1010', 'accounts.0.name': 'Bank', 'accounts.0.kind': 'cash' };
    const review = await one.set.save(one.page, answers, 'review'); t.diagnostic(`TOLD the review: ${String(review.status)} ${review.text.slice(0, 600)}`);
    assert.equal(review.status, 200, 'the books of a company without papers cannot be started'); const done = await one.set.yes(review); t.diagnostic(`TOLD done: ${done.text.slice(0, 300)}`);
    assert.equal(await s.firstDay(), firstOf(-1), 'the books did not begin');
    assert.match(there.text, /has issued papers already/u, 'an unseen paper is not said to be there'); void partOn; void oneListAway; void readyList; void START_ACCOUNTS_SOURCE;
  }, { authored: addTo(withoutBooks(), invoiceType) as never });
});
