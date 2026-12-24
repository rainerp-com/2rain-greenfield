// postgres-suite: postgres-335 (estimate 188 s)
/**
 * RETURN-CREDIT-1 with MERGE-RECORDS-1: 7 at 5.00 are billed and paid, 2 come
 * back and the order is closed. Its customer is owed 10.00, and once it is
 * merged away no credit can be drafted for it. The merge says so before the
 * yes: which order, how much and what to do. It does not refuse, because goods
 * can be settled in a way nothing stored tells (a credit that names no invoice
 * line, or kept by agreement), and then nobody could ever merge.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { recordMergeHref } from '../../apps/web/src/record-merge.js';
import { unseatOwner } from '../helpers/staff-books-start.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { returnCreditBench } from '../helpers/return-credit-world.js';
import { slipCreditInitial } from '../helpers/slip-credits.js';
import { BILL, CREDIT, ORDER } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

const ns = 'northstar.app:';

test('a merge names the credit its customer is still owed', async () => {
  // A confirmation is held by the server that issued it.
  let sticky = false;
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const w = await returnCreditBench(f, session);
      const { b } = w;
      const entity = `${ns}entity.party`;
      const page = recordMergeHref({
        entityId: entity,
        duplicateId: w.customer,
        keepId: w.other,
      });
      const listed = (html: string, name: string) =>
        [
          ...(
            new RegExp(`<ul ${name}>(.*?)</ul>`, 'su').exec(html)?.[1] ?? ''
          ).matchAll(/<li>(.*?)<\/li>/gsu),
        ].map(([, text]) => text!);
      const blockers = (html: string) =>
        [...html.matchAll(/data-merge-blocker="([^"]*)"/gu)].map(
          ([, type]) => type!,
        );
      /** What the page says about goods that came back, where nothing blocks. */
      const said = async () => {
        const { html } = await session.visit(page);
        assert.deepEqual(blockers(html), [], html);
        assert.ok(html.includes('name="mergeToken"'), html);
        return listed(html, 'data-merge-effects').filter((line) =>
          line.includes('came back'),
        );
      };
      /** The page is read, `meanwhile` happens, then Merge is pressed. */
      const confirmed = async (meanwhile?: () => Promise<unknown>) => {
        sticky = true;
        const { html } = await session.visit(page);
        const [own] = html
          .match(/<form\b.*?<\/form>/gsu)!
          .filter((one) => one.includes('name="mergeToken"'));
        const form = new URLSearchParams(
          [...own!.matchAll(/<input\b[^>]*>/gu)].map(([input]) => [
            /name="([^"]*)"/u.exec(input)![1]!,
            /value="([^"]*)"/u.exec(input)?.[1] ?? '',
          ]),
        );
        sticky = false;
        await meanwhile?.();
        sticky = true;
        const answer = await session.visit(page, form);
        sticky = false;
        return answer;
      };
      const kit = await w.item('KIT-6', '100');
      /** 7 at 5.00 taken, billed and paid; `back` of them came back; closed. */
      const sold = async (name: string, back?: string) => {
        const order = await w.order(name, [
          kit,
          '7',
          { charge: '35', unit_price: '5' },
        ]);
        const slip = await w.ship(order.id);
        const bill = await w.billed(order.id);
        await w.paid(bill.id, '35');
        const put = (quantity: string) =>
          w.back(order.id, slip, [[order.lines[0]!, quantity]]);
        if (back) await put(back);
        await w.done(
          w.press(`${ns}operation.${ORDER}_action_close`, {
            recordId: order.id,
            expectedRevision: await w.revision(
              `${ns}entity.${ORDER}`,
              order.id,
            ),
          }),
        );
        return { ...order, bill, put };
      };
      const kept = await sold('Order K');
      assert.deepEqual(await said(), [], 'nothing came back');
      await sold('Order M', '2');
      const names = (amount: string) => [
        `Billed goods came back and are not credited yet on Order M${amount}. Credit them first: once A (C-01) is merged, no credit can be drafted for it until it is restored. Go on only if they were settled another way.`,
      ];
      assert.deepEqual(
        await said(),
        names(' (CAD 10.00)'),
        'a customer who is owed a credit is merged away without a word',
      );
      // Goods that come back between the page and the yes are read first.
      const late = await confirmed(() => kept.put('1'));
      assert.ok(
        late.html.includes('data-merge-refused="changed"'),
        `a credit that came up meanwhile was not shown: ${String(late.status)}`,
      );
      assert.match(
        (await said())[0]!,
        /on Order [KM] \(CAD (?:5|10)\.00\), Order [KM] \(CAD (?:5|10)\.00\)\./u,
      );
      // What it advises works: drafted and issued on the closed order.
      await w.done(w.draftCredit(kept.id));
      const [draft] = (await w.credits()).filter((c) => c.state === 'draft');
      assert.deepEqual(
        draft!.lines.map((l) => [l.quantity, l.amount]),
        [['1', '5']],
      );
      // An open draft stands in the way by itself, by name.
      assert.ok(
        blockers((await session.visit(page)).html).includes(
          `${ns}entity.${CREDIT}`,
        ),
      );
      await b.issue(CREDIT, draft!.id);
      // Issued it is money the customer still has with us: that blocks too.
      assert.deepEqual(blockers((await session.visit(page)).html), [
        `${ns}entity.${CREDIT}`,
      ]);
      assert.equal((await b.header(BILL, kept.bill.id)).balance, '0');
      await w.voided(CREDIT, draft!.id);
      // It is no refusal: merged, no credit can be drafted for it, as said, and
      // it can again once it is restored.
      const merged = await confirmed();
      assert.ok(
        merged.html.includes('data-merged'),
        `the merge was refused: ${String(merged.status)}`,
      );
      await assert.rejects(
        w.draftCredit(kept.id),
        /cannot accept active dependents/u,
        'the merge says something about later credits that is not true',
      );
      await w.done(
        w.press(`${ns}operation.party_restore`, {
          recordId: w.customer,
          expectedRevision: await w.revision(entity, w.customer),
        }),
      );
      assert.equal((await w.preview(kept.id))?.kind, 'preview');
      // Who may not read the bills reads that something is open on which order:
      // no figure, and not that billed goods came back.
      await unseatOwner(f.pool, f.realm, `${ns}permission.${BILL}_lines_read`);
      const { html } = await session.visit(page);
      assert.deepEqual(blockers(html), [], html);
      const effects = listed(html, 'data-merge-effects').join('\n');
      assert.doesNotMatch(
        effects,
        /CAD|\d\.\d/u,
        'an amount was told to a person who may not read the bill',
      );
      assert.doesNotMatch(
        effects,
        /billed|came back|credit/iu,
        'goods that came back were told to a person who may not read the bill',
      );
      assert.match(
        effects,
        /^Something is still open on Order [KM], Order [KM] that you may not see\. Ask someone who may see all of it before you go on: once A \(C-01\) is merged, it may not be possible to settle it until A \(C-01\) is restored\.$/mu,
      );
    },
    {
      drafts: true,
      initial: slipCreditInitial(true),
      sticky: () => sticky,
    },
  );
});
